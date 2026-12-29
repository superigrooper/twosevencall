export function isLocalServerSessionId(value: string): boolean {
  return (
    value.length > 0 &&
    value.length <= 128 &&
    value.trim() === value &&
    !/[\u0000-\u001f/\\]/.test(value)
  );
}
