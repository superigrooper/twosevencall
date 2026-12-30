use std::error::Error;
use std::io::{Read, Write};
use std::net::{SocketAddr, TcpListener, TcpStream};
use std::sync::Mutex;
use std::thread;
use std::time::{Duration, Instant};

use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use tauri::webview::{cookie::SameSite, Cookie};
use tauri::{Manager, RunEvent};
use tauri_plugin_shell::process::{CommandChild, CommandEvent};
use tauri_plugin_shell::ShellExt;

const STARTUP_TIMEOUT: Duration = Duration::from_secs(60);
const HEALTH_RETRY_INTERVAL: Duration = Duration::from_millis(250);
const HOST_SESSION_COOKIE_NAME: &str = "twosevencall_local_host";

#[derive(Default)]
struct SidecarState {
    child: Mutex<Option<CommandChild>>,
}

pub fn run() {
    let app = tauri::Builder::default()
        .manage(SidecarState::default())
        .plugin(tauri_plugin_shell::init())
        .setup(|app| {
            match start_local_server(app) {
                Ok((port, host_cookie)) => {
                    let window = app
                        .get_webview_window("main")
                        .ok_or_else(|| std::io::Error::other("Main window is missing"))?;
                    window.set_cookie(host_cookie)?;
                    let url = format!("http://127.0.0.1:{port}/");
                    window.navigate(url.parse()?)?;
                    window.show()?;
                    Ok(())
                }
                Err(error) => {
                    stop_sidecar(&app.state::<SidecarState>());
                    Err(error)
                }
            }
        })
        .build(tauri::generate_context!())
        .expect("TWOSEVENCALL desktop sidecar failed to build");

    app.run(|app_handle, event| {
        if let RunEvent::Exit = event {
            stop_sidecar(&app_handle.state::<SidecarState>());
        }
    });
}

fn start_local_server<R: tauri::Runtime>(
    app: &mut tauri::App<R>,
) -> Result<(u16, Cookie<'static>), Box<dyn Error>> {
    let resource_directory = app.path().resource_dir()?;
    let standalone_directory = resource_directory.join("resources").join("standalone");
    let server_entry = standalone_directory.join("server.js");

    if !server_entry.is_file() {
        return Err(std::io::Error::other(format!(
            "Bundled standalone server is missing: {}",
            server_entry.display()
        ))
        .into());
    }

    let data_directory = app.path().app_data_dir()?;
    std::fs::create_dir_all(&data_directory)?;

    let port = available_loopback_port()?;
    let bootstrap_token = create_bootstrap_token()?;

    let command = app
        .shell()
        .sidecar("node")?
        .arg("server.js")
        .current_dir(&standalone_directory)
        .env("NODE_ENV", "production")
        .env("HOSTNAME", "0.0.0.0")
        .env("PORT", port.to_string())
        .env("TWOSEVENCALL_MODE", "local")
        .env(
            "TWOSEVENCALL_DATA_DIR",
            data_directory.to_string_lossy().to_string(),
        )
        .env(
            "TWOSEVENCALL_LOCAL_SERVER_BOOTSTRAP_TOKEN",
            bootstrap_token.clone(),
        )
        .env("NEXT_TELEMETRY_DISABLED", "1")
        .kill_on_drop(true)
        .set_process_group(true);

    let (mut events, child) = command.spawn()?;
    {
        let state = app.state::<SidecarState>();
        let mut managed_child = state
            .child
            .lock()
            .map_err(|_| std::io::Error::other("Sidecar state lock is poisoned"))?;
        *managed_child = Some(child);
    }

    wait_for_health(port, || events.try_recv().ok())?;
    let host_cookie = bootstrap_local_server_host(port, &bootstrap_token)?;

    let app_handle = app.handle().clone();
    tauri::async_runtime::spawn(async move {
        while let Some(event) = events.recv().await {
            if let CommandEvent::Terminated(payload) = event {
                eprintln!("TWOSEVENCALL local server terminated: {payload:?}");
                app_handle.exit(1);
                break;
            }
        }
    });

    Ok((port, host_cookie))
}

fn available_loopback_port() -> Result<u16, std::io::Error> {
    let listener = TcpListener::bind(("127.0.0.1", 0))?;
    let port = listener.local_addr()?.port();
    drop(listener);
    Ok(port)
}

fn create_bootstrap_token() -> Result<String, std::io::Error> {
    let mut bytes = [0_u8; 32];
    getrandom::fill(&mut bytes).map_err(|error| {
        std::io::Error::other(format!(
            "Secure bootstrap token generation failed: {error}"
        ))
    })?;
    Ok(URL_SAFE_NO_PAD.encode(bytes))
}

fn bootstrap_local_server_host(
    port: u16,
    bootstrap_token: &str,
) -> Result<Cookie<'static>, Box<dyn Error>> {
    let address = SocketAddr::from(([127, 0, 0, 1], port));
    let mut stream = TcpStream::connect_timeout(&address, Duration::from_secs(2))?;
    stream.set_read_timeout(Some(Duration::from_secs(2)))?;
    stream.set_write_timeout(Some(Duration::from_secs(2)))?;

    let request = format!(
        "POST /api/local/auth/bootstrap HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nOrigin: http://127.0.0.1:{port}\r\nAuthorization: Bearer {bootstrap_token}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
    );

    stream.write_all(request.as_bytes())?;
    let mut response = Vec::new();
    stream.read_to_end(&mut response)?;

    let separator = response
        .windows(4)
        .position(|window| window == b"\r\n\r\n")
        .ok_or_else(|| std::io::Error::other("Bootstrap response has no HTTP headers"))?;
    let headers = String::from_utf8_lossy(&response[..separator]);
    let status_code = headers
        .lines()
        .next()
        .and_then(|line| line.split_whitespace().nth(1));

    if status_code != Some("200") {
        return Err(std::io::Error::other(format!(
            "Local host bootstrap failed with HTTP {}",
            status_code.unwrap_or("unknown")
        ))
        .into());
    }

    let set_cookie = headers
        .lines()
        .find_map(|line| {
            let (name, value) = line.split_once(':')?;
            name.eq_ignore_ascii_case("set-cookie")
                .then_some(value.trim())
        })
        .ok_or_else(|| std::io::Error::other("Bootstrap response has no host cookie"))?;

    parse_host_session_cookie(set_cookie)
}

fn parse_host_session_cookie(set_cookie: &str) -> Result<Cookie<'static>, Box<dyn Error>> {
    let mut cookie = Cookie::parse(set_cookie.to_owned())?;
    if cookie.name() != HOST_SESSION_COOKIE_NAME {
        return Err(std::io::Error::other("Bootstrap returned an unexpected cookie").into());
    }

    cookie.set_domain("127.0.0.1");
    cookie.set_path("/api/local");
    cookie.set_http_only(true);
    cookie.set_secure(false);
    cookie.set_same_site(SameSite::Strict);

    Ok(cookie.into_owned())
}

fn wait_for_health<F>(port: u16, mut next_event: F) -> Result<(), Box<dyn Error>>
where
    F: FnMut() -> Option<CommandEvent>,
{
    let deadline = Instant::now() + STARTUP_TIMEOUT;

    while Instant::now() < deadline {
        while let Some(event) = next_event() {
            match event {
                CommandEvent::Terminated(payload) => {
                    return Err(std::io::Error::other(format!(
                        "Local server exited before readiness: {payload:?}"
                    ))
                    .into());
                }
                CommandEvent::Error(error) => {
                    return Err(std::io::Error::other(format!(
                        "Unable to read local server process: {error}"
                    ))
                    .into());
                }
                _ => {}
            }
        }

        if health_check(port) {
            return Ok(());
        }

        thread::sleep(HEALTH_RETRY_INTERVAL);
    }

    Err(std::io::Error::other(format!(
        "Local server did not become healthy within {} seconds",
        STARTUP_TIMEOUT.as_secs()
    ))
    .into())
}

fn health_check(port: u16) -> bool {
    let address = SocketAddr::from(([127, 0, 0, 1], port));
    let Ok(mut stream) = TcpStream::connect_timeout(&address, Duration::from_millis(500)) else {
        return false;
    };

    let _ = stream.set_read_timeout(Some(Duration::from_secs(1)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(1)));

    let request = format!(
        "GET /api/local/health HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nAccept: application/json\r\nConnection: close\r\n\r\n"
    );

    if stream.write_all(request.as_bytes()).is_err() {
        return false;
    }

    let mut response = Vec::new();
    if stream.read_to_end(&mut response).is_err() {
        return false;
    }

    health_response_is_ready(&response)
}

fn health_response_is_ready(response: &[u8]) -> bool {
    let Some(separator) = response.windows(4).position(|window| window == b"\r\n\r\n") else {
        return false;
    };

    let headers = String::from_utf8_lossy(&response[..separator]);
    let status_code = headers
        .lines()
        .next()
        .and_then(|line| line.split_whitespace().nth(1));

    if status_code != Some("200") {
        return false;
    }

    let body = &response[separator + 4..];
    let body = if headers
        .to_ascii_lowercase()
        .contains("transfer-encoding: chunked")
    {
        let Some(decoded) = decode_chunked_body(body) else {
            return false;
        };
        decoded
    } else {
        body.to_vec()
    };

    let Ok(payload) = serde_json::from_slice::<serde_json::Value>(&body) else {
        return false;
    };

    payload.get("status").and_then(|value| value.as_str()) == Some("ok")
        && payload.get("profile").and_then(|value| value.as_str()) == Some("local")
        && payload.get("storage").and_then(|value| value.as_str()) == Some("sqlite")
}

fn decode_chunked_body(mut remaining: &[u8]) -> Option<Vec<u8>> {
    let mut decoded = Vec::new();

    loop {
        let line_end = remaining.windows(2).position(|window| window == b"\r\n")?;
        let size_line = std::str::from_utf8(&remaining[..line_end]).ok()?;
        let size = usize::from_str_radix(size_line.split(';').next()?.trim(), 16).ok()?;
        remaining = &remaining[line_end + 2..];

        if size == 0 {
            return Some(decoded);
        }

        if remaining.len() < size + 2 || &remaining[size..size + 2] != b"\r\n" {
            return None;
        }

        decoded.extend_from_slice(&remaining[..size]);
        remaining = &remaining[size + 2..];
    }
}

fn stop_sidecar(state: &SidecarState) {
    let child = state
        .child
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
        .take();

    if let Some(child) = child {
        if let Err(error) = child.kill() {
            eprintln!("Unable to stop TWOSEVENCALL local server: {error}");
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{health_response_is_ready, SameSite};

    const HEALTH_BODY: &str = r#"{"status":"ok","profile":"local","storage":"sqlite"}"#;


    #[test]
    fn generates_a_server_compatible_bootstrap_token() {
        let token = super::create_bootstrap_token().expect("token generation should succeed");

        assert_eq!(token.len(), 43);
        assert!(token
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'_' || byte == b'-'));
    }

    #[test]
    fn preserves_the_host_session_cookie_security_attributes() {
        let cookie = super::parse_host_session_cookie(
            "twosevencall_local_host=payload.signature; Path=/api/local; Max-Age=86400; HttpOnly; SameSite=Strict",
        )
        .expect("server host cookie should parse");

        assert_eq!(cookie.domain(), Some("127.0.0.1"));
        assert_eq!(cookie.path(), Some("/api/local"));
        assert_eq!(cookie.http_only(), Some(true));
        assert_eq!(cookie.secure(), Some(false));
        assert_eq!(cookie.same_site(), Some(SameSite::Strict));
        assert_eq!(
            cookie.max_age().map(|duration| duration.whole_seconds()),
            Some(86_400)
        );
    }

    #[test]
    fn accepts_the_expected_local_sqlite_health_response() {
        let response = format!(
            "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
            HEALTH_BODY.len(),
            HEALTH_BODY
        );

        assert!(health_response_is_ready(response.as_bytes()));
    }

    #[test]
    fn rejects_a_non_local_or_unhealthy_response() {
        let response = b"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nConnection: close\r\n\r\n{\"status\":\"ok\",\"profile\":\"web\",\"storage\":\"sqlite\"}";

        assert!(!health_response_is_ready(response));
    }

    #[test]
    fn accepts_a_chunked_health_response() {
        let response = format!(
            "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n{:x}\r\n{}\r\n0\r\n\r\n",
            HEALTH_BODY.len(),
            HEALTH_BODY
        );

        assert!(health_response_is_ready(response.as_bytes()));
    }
}
