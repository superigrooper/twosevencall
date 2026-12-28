"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import AppBuildDetails from "@/components/AppBuildDetails";
import Footer from "@/components/Footer";
import PwaControls from "@/components/PwaControls";
import { useLanguage } from "@/i18n/LanguageProvider";
import { usePokerStore } from "@/store/usePokerStore";
import type { Theme } from "@/types/poker";
import getThemeClass from "@/utils/getThemeClass";

const sectionClass =
  "scroll-mt-24 rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-5 sm:p-6";
const headingClass =
  "mb-3 text-lg font-semibold tracking-tight text-[var(--ru-color-text)] sm:text-xl";
const paragraphClass = "text-sm leading-7 text-[var(--ru-color-text-muted)]";
const listClass =
  "mt-3 list-disc space-y-2 pl-5 text-sm leading-7 text-[var(--ru-color-text-muted)]";

const guideSections = [
  { href: "#start", label: "Начало работы" },
  { href: "#tournament-manager", label: "Турнирный менеджер" },
  { href: "#timer", label: "Быстрая игра" },
  { href: "#structures", label: "Пресеты и структуры" },
  { href: "#horse", label: "H.O.R.S.E." },
  { href: "#other", label: "Инструменты и данные" },
  { href: "#app-build", label: "Версия и сборка" },
];

export default function GuidePage() {
  const { t } = useLanguage();
  const theme: Theme = usePokerStore((state) => state.theme);
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  if (!isMounted) return null;

  return (
    <div
      className={`min-h-[calc(100dvh-4rem)] w-full bg-[var(--ru-color-app-bg)] px-3 py-6 font-sans transition-colors duration-200 md:px-6 md:py-7 ${getThemeClass(theme)}`}
    >
      <div
        data-testid="app-content-container"
        className="mx-auto flex w-full max-w-[1920px] flex-col"
      >
        <header
          data-testid="page-intro"
          className="mb-6 border-b border-[var(--ru-color-border)] pb-5 sm:mb-7 sm:pb-6"
        >
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--ru-color-text-subtle)]">
            {t("TWOSEVENCALL · Руководство по приложению")}
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-[var(--ru-color-text)] sm:text-[28px]">
            {t("О приложении")}
          </h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-[var(--ru-color-text-muted)]">
            {t(
              "TWOSEVENCALL — менеджер для подготовки, проведения и анализа покерных турниров. Здесь описаны работа с участниками, блайндами, взносами, таймером, выплатами, историей и отчётами.",
            )}
          </p>

          <div className="mt-6 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <Link
              href="/tournaments"
              className="inline-flex min-h-11 items-center rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-4 py-3 text-sm font-medium text-[var(--ru-color-text)] transition-colors hover:border-[var(--ru-color-accent)] hover:bg-[var(--ru-color-surface-muted)] hover:text-[var(--ru-color-accent)]"
            >
              {t("Мои турниры")}
            </Link>
            <Link
              href="/timer"
              className="inline-flex min-h-11 items-center rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-4 py-3 text-sm font-medium text-[var(--ru-color-text)] transition-colors hover:border-[var(--ru-color-accent)] hover:bg-[var(--ru-color-surface-muted)] hover:text-[var(--ru-color-accent)]"
            >
              {t("Быстрая игра")}
            </Link>
            <Link
              href="/horse"
              className="inline-flex min-h-11 items-center rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-4 py-3 text-sm font-medium text-[var(--ru-color-text)] transition-colors hover:border-[var(--ru-color-accent)] hover:bg-[var(--ru-color-surface-muted)] hover:text-[var(--ru-color-accent)]"
            >
              H.O.R.S.E.
            </Link>
            <Link
              href="/tools"
              className="inline-flex min-h-11 items-center rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-4 py-3 text-sm font-medium text-[var(--ru-color-text)] transition-colors hover:border-[var(--ru-color-accent)] hover:bg-[var(--ru-color-surface-muted)] hover:text-[var(--ru-color-accent)]"
            >
              {t("Инструменты")}
            </Link>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-4 py-3">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-[var(--ru-color-text)]">
                {t("Установка приложения")}
              </h2>
              <p className="mt-1 text-sm text-[var(--ru-color-text-muted)]">
                {t(
                  "Добавьте TWOSEVENCALL на главный экран для быстрого запуска.",
                )}
              </p>
            </div>
            <PwaControls showOnlineStatus={false} />
          </div>
        </header>

        <nav
          aria-label={t("Разделы руководства")}
          className="mb-6 flex flex-wrap gap-2 border-b border-[var(--ru-color-border)] pb-4"
        >
          {guideSections.map((section) => (
            <a
              key={section.href}
              href={section.href}
              className="rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-3 py-2 text-xs font-medium text-[var(--ru-color-text-muted)] transition-colors hover:border-[var(--ru-color-accent)] hover:bg-[var(--ru-color-surface-muted)] hover:text-[var(--ru-color-accent)]"
            >
              {t(section.label)}
            </a>
          ))}
        </nav>

        <main className="flex-1 space-y-4 sm:space-y-5">
          <section id="start" className={sectionClass}>
            <h2 className={headingClass}>{t("Начало работы")}</h2>
            <p className={paragraphClass}>
              {t(
                "TWOSEVENCALL объединяет два самостоятельных игровых режима. Классический турнирный таймер работает по времени уровней и перерывов. H.O.R.S.E. переключает дисциплины после заданного числа раздач. У режимов отдельные настройки, структуры и сохранённый игровой прогресс.",
              )}
            </p>
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              <div className="rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] p-4">
                <h3 className="mb-1 font-semibold text-[var(--ru-color-text)]">
                  {t("Менеджер турниров")}
                </h3>
                <p className="text-sm leading-6 text-[var(--ru-color-text-muted)]">
                  {t(
                    "Создание турнира, регистрация участников, учёт взносов и стеков, выплаты, история операций и итоговый отчёт.",
                  )}
                </p>
              </div>
              <div className="rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] p-4">
                <h3 className="mb-1 font-semibold text-[var(--ru-color-text)]">
                  {t("Дополнительные режимы")}
                </h3>
                <p className="text-sm leading-6 text-[var(--ru-color-text-muted)]">
                  {t(
                    "Классический таймер для быстрой игры и H.O.R.S.E. с учётом раздач, сменой дисциплин и структурой Small Bet / Big Bet.",
                  )}
                </p>
              </div>
            </div>
          </section>

          <section id="tournament-manager" className={sectionClass}>
            <h2 className={headingClass}>{t("Турнирный менеджер")}</h2>
            <p className={paragraphClass}>
              {t(
                "Турнирный менеджер предназначен для подготовки, проведения и завершения турниров. Он хранит настройки, участников, взносы, состояние таймера и результаты конкретной сессии. Откройте раздел «Мои турниры», чтобы создать новый турнир или вернуться к уже начатому.",
              )}
            </p>
            <div className="mt-4">
              <Link
                href="/tournaments"
                className="inline-flex min-h-10 items-center rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-4 py-2 text-sm font-semibold text-[var(--ru-color-text)] transition-colors hover:border-[var(--ru-color-accent)] hover:bg-[var(--ru-color-surface-muted)] hover:text-[var(--ru-color-accent)]"
              >
                {t("Открыть «Мои турниры» →")}
              </Link>
            </div>

            <h3 className="mt-6 font-semibold text-[var(--ru-color-text)]">
              {t("Черновики и шаблоны — в чём разница")}
            </h3>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <div className="rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] p-4">
                <h4 className="font-semibold text-[var(--ru-color-text)]">
                  {t("Черновик турнира")}
                </h4>
                <p className="mt-2 text-sm leading-6 text-[var(--ru-color-text-muted)]">
                  {t(
                    "Незавершённое создание конкретного турнира. Черновик создаётся автоматически при открытии мастера, а изменения сохраняются по мере ввода. Можно выйти к списку турниров и продолжить настройку позже — отдельная команда сохранения не нужна.",
                  )}
                </p>
              </div>
              <div className="rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] p-4">
                <h4 className="font-semibold text-[var(--ru-color-text)]">
                  {t("Шаблон турнира")}
                </h4>
                <p className="mt-2 text-sm leading-6 text-[var(--ru-color-text-muted)]">
                  {t(
                    "Отдельно сохранённая копия настроек для повторного использования. В шаблон входят бай-ин, стартовый стек, структура блайндов, правила ребаев и аддонов, поздняя регистрация и схема выплат. Список участников, таймер и состояние конкретного турнира в шаблон не входят.",
                  )}
                </p>
              </div>
            </div>
            <p className={`${paragraphClass} mt-3`}>
              {t(
                "Чтобы создать шаблон, нажмите «Сохранить как шаблон» в мастере. Позже на странице «Мои турниры» можно создать новый черновик на основе шаблона. При этом исходный шаблон останется доступен для следующих турниров. Команда «К списку турниров» только закрывает мастер: текущий черновик уже сохранён автоматически.",
              )}
            </p>

            <h3 className="mt-6 font-semibold text-[var(--ru-color-text)]">
              {t("Пять этапов создания турнира")}
            </h3>
            <p className={paragraphClass}>
              {t(
                "В верхней части мастера расположены номера этапов. Нажмите номер, чтобы перейти к нужному разделу напрямую. Возвращаться через кнопку «Назад» для каждого перехода не требуется; уже введённые данные остаются в черновике.",
              )}
            </p>
            <ol className="mt-3 list-decimal space-y-3 pl-5 text-sm leading-7 text-[var(--ru-color-text-muted)]">
              <li>
                <strong className="text-[var(--ru-color-text)]">
                  {t("Игроки и бай-ин.")}
                </strong>{" "}
                {t(
                  "Задайте название турнира, размер бай-ина и стартовый стек. Добавьте участников по именам. Каждый зарегистрированный игрок получает один стартовый бай-ин. При необходимости загрузите сохранённый список имён, обновите его или сохраните новый. Удаление участника из черновика, замена текущего состава сохранённым списком, перезапись активного списка и сохранение под уже существующим названием требуют подтверждения.",
                )}
                </li>
              <li>
                <strong className="text-[var(--ru-color-text)]">
                  {t("Блайнды.")}
                </strong>{" "}
                {t(
                  "Выберите стандартный или пользовательский пресет либо соберите сетку вручную. Настройте начальный большой блайнд, длительность уровней, правило роста блайндов, анте и перерывы. Каждую строку можно изменить отдельно; уровни и перерывы можно вставлять в нужное место и удалять. При необходимости импортируйте или экспортируйте структуру в JSON. Если генерация сетки или импорт JSON заменит ручные несохранённые изменения, приложение предварительно попросит подтверждение.",
                )}
                </li>
              <li>
                <strong className="text-[var(--ru-color-text)]">
                  {t("Ребаи и аддоны.")}
                </strong>{" "}
                {t(
                  "Включите или отключите дополнительные покупки, задайте их стоимость и количество фишек, ограничение по уровню и правила доступности. Аддон можно привязать к перерыву после выбранного уровня. Здесь же настраивается поздняя регистрация.",
                )}
                </li>
              <li>
                <strong className="text-[var(--ru-color-text)]">
                  {t("Выплаты.")}
                </strong>{" "}
                {t(
                  "Выберите профиль распределения призового фонда или настройте призовые места вручную. Доли всех мест в сумме должны составлять 100%; рядом отображаются рассчитанные денежные выплаты.",
                )}
                </li>
              <li>
                <strong className="text-[var(--ru-color-text)]">
                  {t("Проверка.")}
                </strong>{" "}
                {t(
                  "Проверьте название, параметры, список участников, структуру блайндов и выплаты. Если всё готово, нажмите «Начать турнир». Если обязательные данные отсутствуют или некорректны, приложение покажет ошибки и не запустит сессию.",
                )}
                </li>
            </ol>

            <h3 className="mt-6 font-semibold text-[var(--ru-color-text)]">
              {t("Настройка сетки блайндов")}
            </h3>
            <p className={paragraphClass}>
              {t(
                "В редакторе структуры доступны стандартная лестница, фиксированный шаг, рост в процентах и множитель. Укажите число игровых уровней и правило округления. Нажмите «Сформировать сетку по выбранному правилу», чтобы применить параметры к таблице: изменение параметров само по себе не перезаписывает уже созданные строки. После генерации можно вручную исправить большой и малый блайнды, анте и длительность, а также добавить отдельные уровни и перерывы.",
              )}
            </p>
            <ul className={listClass}>
              <li>
                {t(
                  "Кнопка «Пересчитать ниже» обновляет большие блайнды следующих игровых уровней по текущему правилу, сохраняя перерывы на своих местах.",
                )}
              </li>
              <li>
                {t(
                  "Включите «Разрешить нестандартные значения блайндов», чтобы использовать собственные значения, шаги, проценты или множители.",
                )}
              </li>
              <li>
                {t(
                  "«Сохранить как шаблон» сохраняет параметры всего турнира. Если нужно сохранить только сетку для повторного применения в приложении, используйте поле «Сохранить структуру в “Мои структуры”» в редакторе блайндов.",
                )}
              </li>
              <li>
                {t(
                  "JSON-файл содержит настройки, правило генерации и таблицу. Если в редакторе есть несохранённые изменения, импорт заменит их только после подтверждения. Для применения изменений к турниру сохраните сетку кнопкой внизу редактора.",
                )}
              </li>
            </ul>

            <h3 className="mt-6 font-semibold text-[var(--ru-color-text)]">
              {t("Управление текущим турниром")}
            </h3>
            <p className={paragraphClass}>
              {t(
                "После запуска откроется экран с таймером, текущим и следующим уровнем, призовым фондом, статистикой и списком участников. Таймер можно запускать, ставить на паузу и вручную переключать уровни. При переходе между уровнями структура и длительность берутся из сохранённой сетки.",
              )}
            </p>
            <ul className={listClass}>
              <li>
                <strong>{t("Регистрация.")}</strong>{" "}
                  {t(
                    "Нового участника можно добавить, пока открыта поздняя регистрация. После её закрытия кнопка регистрации становится недоступной.",
                  )}
                </li>
              <li>
                <strong>{t("Ребаи и аддоны.")}</strong>{" "}
                  {t(
                    "Операции доступны только в соответствии с выбранными правилами: ребай — до указанного предельного уровня, аддон — в перерыве после заданного уровня. Перед записью покупки нужно подтвердить действие; взносы включаются в призовой фонд.",
                  )}
                </li>
              <li>
                <strong>{t("Выбытие и стек.")}</strong>{" "}
                  {t(
                    "Выбытие и возвращение игрока требуют подтверждения: возврат может изменить места остальных участников, а последнее выбытие из двух оставшихся игроков автоматически завершит турнир. Текущий стек можно вручную корректировать. Средний стек, общее количество фишек и стадия турнира рассчитываются автоматически.",
                  )}
                </li>
              <li>
                <strong>{t("Выплаты.")}</strong>{" "}
                  {t(
                    "Сетка показывает денежные суммы по текущему призовому фонду. В завершённом турнире доступны места, взносы, выплаты и экспорт итогов в CSV.",
                  )}
                </li>
            </ul>
            <p className={`${paragraphClass} mt-3`}>
              {t(
                "Когда остаётся один активный игрок, турнир завершается автоматически: последнему участнику присваивается первое место, а таймер останавливается. Ручное завершение возможно только после того, как определены места всех участников.",
              )}
            </p>

            <h3 className="mt-6 font-semibold text-[var(--ru-color-text)]">
              {t("История операций и отчёт")}
            </h3>
            <p className={paragraphClass}>
              {t(
                "В истории турнира сохраняются регистрация, покупки, изменения стеков, выбытия и действия таймера. Для некоторых последних операций доступна отмена, если состояние турнира не изменилось после них. Отмена добавляет отдельное компенсирующее событие: исходная запись остаётся в журнале и помечается как отменённая. Ручное завершение и сделку ICM, а также автоматическое завершение после последнего выбытия можно отменить только при наличии полного снимка и пока завершение остаётся последней операцией.",
              )}
            </p>
            <p className={`${paragraphClass} mt-3`}>
              {t("В разделе")} <strong>{t("«Отчёт турнира»")}</strong>{" "}
                {t(
                  "собраны настройки и структура турнира, результаты и стеки участников, финансовый журнал, выплаты и полная хронология событий. Для каждого события указаны оператор, источник (приложение, мобильный пульт или система) и подпись устройства. Действия с телефона отражаются как выполненные мобильным пультом и его устройством. Имя оператора вводится пользователем и не является проверенной учётной записью. Отчёт можно распечатать или сохранить в PDF.",
                )}
            </p>

            <h3 className="mt-6 font-semibold text-[var(--ru-color-text)]">
              {t("ТВ-экран и мобильный пульт")}
            </h3>
            <p className={paragraphClass}>
              {t(
                "Для показа текущего турнира на другом устройстве включите удалённую ТВ-трансляцию на странице управления. ТВ-ссылка открывает экран только для просмотра. Отдельная ссылка мобильного пульта позволяет с доверенного телефона управлять таймером, регистрацией, ребаями, аддонами, стеками и выбытием игроков. Не публикуйте эти ссылки открыто: ссылка пульта предоставляет доступ к управлению. Локальный турнир на компьютере организатора продолжает работать без сети. На ТВ-устройстве последний полученный публичный снимок хранится в IndexedDB до 24 часов и может быть показан офлайн с предупреждением «ОФЛАЙН»; он не обновляется без сети и не является текущим состоянием турнира. На мобильном пульте только команда «Пауза» может кратковременно ожидать отправки после восстановления связи — не более 30 секунд и только после подключения пульта. Незавершённая команда и её идентификатор сохраняются в localStorage телефона, поэтому очередь и проверка результата восстанавливаются после перезагрузки страницы; данные доступа в эту запись не входят. Возобновление таймера, смена уровня и все действия с игроками требуют онлайн-подтверждения компьютера организатора. Выбытие, возвращение игрока, ребай и аддон на мобильном пульте также требуют отдельного подтверждения.",
              )}
            </p>
            <p className={`${paragraphClass} mt-3`}>
              {t(
                "Настройки, черновики, участники, таймер, взносы и история турнира сохраняются локально в браузере организатора. Они не синхронизируются между разными браузерами и устройствами как основное хранилище турнира. Для защиты данных регулярно создавайте резервную копию в разделе «Данные и резервные копии».",
              )}
            </p>
          </section>

          <section id="timer" className={sectionClass}>
            <h2 className={headingClass}>{t("Быстрая игра")}</h2>
            <p className={paragraphClass}>
              {t(
                "Откройте раздел «Быстрая игра». Над карточкой находятся кнопки «Пресеты» и «Настройки». Карточка показывает текущий уровень, блайнды, анте, оставшееся время и следующий блок расписания. Открытие панелей пресетов и настроек скрывает карточку, но не останавливает отсчёт.",
              )}
            </p>

            <h3 className="mt-5 font-semibold text-[var(--ru-color-text)]">
              {t("Управление")}
            </h3>
            <ul className={listClass}>
              <li>
                <strong>{t("Старт / Пауза")}</strong>{" "}
                  {t(
                    "— запустить, приостановить или продолжить текущий блок.",
                  )}
                </li>
              <li>
                <strong>{t("След. Ур.")}</strong>{" "}
                  {t(
                    "— вручную перейти к следующему уровню или перерыву.",
                  )}
                </li>
              <li>
                <strong>{t("Полноэкранный режим")}</strong>{" "}
                  {t(
                    "— показать крупную карточку таймера без панелей настроек.",
                  )}
                </li>
              <li>
                <strong>{t("Пробел")}</strong>{" "}
                  {t(
                    "— переключить старт и паузу, когда фокус не находится в поле ввода.",
                  )}
                </li>
            </ul>
            <p className={`${paragraphClass} mt-3`}>
              {t(
                "По окончании блока таймер автоматически переходит к следующей строке расписания и подаёт звуковой сигнал. На последнем блоке расписание завершается. В полноэкранном режиме для выхода можно использовать экранную кнопку или клавишу Escape.",
              )}
            </p>

            <h3 className="mt-5 font-semibold text-[var(--ru-color-text)]">
              {t("Основные настройки")}
            </h3>
            <ul className={listClass}>
              <li>
                <strong>{t("Стартовый ББ")}</strong> {t("и")} <strong>{t("время уровня")}</strong>{" "}
                  {t(
                    "задают начальные параметры структуры.",
                  )}
                </li>
              <li>
                <strong>{t("Анте")}</strong>{" "}
                  {t(
                    "можно отключить, включить обычный режим или BB Ante и указать порог начала.",
                  )}
                </li>
              <li>
                <strong>{t("Перерывы")}</strong>{" "}
                  {t(
                    "добавляются через заданное количество игровых уровней; их длительность задаётся отдельно.",
                  )}
                </li>
              <li>
                <strong>{t("Кастомные значения блайндов")}</strong>{" "}
                  {t(
                    "позволяют задать нестандартный стартовый ББ. Последующие значения продолжают стандартную последовательность.",
                  )}
                </li>
            </ul>
            <p className={`${paragraphClass} mt-3`}>
              {t(
                "После изменения параметров используйте кнопку применения настроек. Приложение пересчитает структуру и начнёт её с первого блока на паузе. Если таймер уже запущен или в нём есть прогресс, перед сбросом появится подтверждение. Отмена сохраняет текущее состояние.",
              )}
            </p>
          </section>

          <section id="structures" className={sectionClass}>
            <h2 className={headingClass}>
              {t("Пресеты и пользовательские структуры")}
            </h2>
            <p className={paragraphClass}>
              {t(
                "Стандартные пресеты позволяют быстро загрузить готовое расписание. При выборе другого пресета структура перестраивается с начала, а таймер ставится на паузу. Если таймер уже запущен или в нём есть прогресс, перед заменой появится подтверждение.",
              )}
            </p>

            <h3 className="mt-5 font-semibold text-[var(--ru-color-text)]">
              {t("Библиотека «Мои структуры»")}
            </h3>
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-7 text-[var(--ru-color-text-muted)]">
              <li>
                {t("Откройте «Настройки» и перейдите к редактору структуры.")}
              </li>
              <li>
                {t(
                  "Настройте уровни, блайнды, анте и перерывы. При необходимости добавьте, удалите или измените строки.",
                )}
              </li>
              <li>
                {t(
                  "В блоке сохранения в «Мои структуры» укажите название и нажмите «Сохранить пресет».",
                )}
              </li>
              <li>
                {t(
                  "Откройте «Пресеты» → «Мои структуры», выберите запись, изучите предварительный просмотр и нажмите «Применить структуру».",
                )}
              </li>
            </ol>
            <p className={`${paragraphClass} mt-3`}>
              {t(
                "Сохранение пресета создаёт копию структуры и параметров, но не меняет текущий таймер. Применение восстанавливает сохранённые уровни и настройки, после чего таймер начинает с первого блока на паузе. Пользовательские записи можно переименовывать и удалять. Название активной структуры отображается в карточке таймера, в том числе в полноэкранном режиме.",
              )}
            </p>

            <h3 className="mt-5 font-semibold text-[var(--ru-color-text)]">
              {t("Ручное редактирование")}
            </h3>
            <ul className={listClass}>
              <li>
                {t(
                  "Изменяйте длительность уровня, большой блайнд и анте непосредственно в строке.",
                )}
              </li>
              <li>
                {t(
                  "Между строками можно вставлять игровые уровни и перерывы; ненужные строки удаляются.",
                )}
              </li>
              <li>
                {t(
                  "Действие «Пересчитать ниже» обновляет последующие значения блайндов, не затрагивая строки выше.",
                )}
              </li>
              <li>
                {t(
                  "«Сформировать сетку по выбранному правилу» заменяет текущую сетку рассчитанной. Если в ней есть ручные изменения, перед заменой появится подтверждение.",
                )}
              </li>
            </ul>
            <p className={`${paragraphClass} mt-3`}>
              {t(
                "Кнопка «Сохранить ручную структуру» применяет черновик к таймеру, заменяет текущую сетку и сбрасывает отсчёт к первому блоку на паузе. Это отличается от «Сохранить пресет»: последняя команда только добавляет копию в библиотеку и не переключает активную структуру. Несохранённый черновик редактора при выходе из настроек не применяется.",
              )}
            </p>
          </section>

          <section id="horse" className={sectionClass}>
            <h2 className={headingClass}>{t("Режим H.O.R.S.E.")}</h2>
            <p className={paragraphClass}>
              {t(
                "В H.O.R.S.E. нет секундного отсчёта игровых уровней: организатор отмечает завершение каждой раздачи кнопкой «Раздача завершена». Дисциплины проходят по кругу H → O → R → S → E: Fixed Limit Hold’em, Fixed Limit Omaha Hi-Lo, Razz, Seven Card Stud и Stud Hi-Lo 8-or-Better.",
              )}
            </p>
            <ul className={listClass}>
              <li>
                {t(
                  "Число раздач в дисциплине определяется количеством игроков на момент её начала.",
                )}
              </li>
              <li>
                {t(
                  "Если изменить число игроков во время дисциплины, новое значение применяется со следующей дисциплины.",
                )}
              </li>
              <li>
                {t(
                  "После заданного числа полных кругов H.O.R.S.E. повышается Small Bet; Big Bet равен двум Small Bet.",
                )}
              </li>
              <li>
                {t(
                  "После заданного количества уровней может начинаться перерыв. Таймер перерыва запускается автоматически.",
                )}
              </li>
              <li>
                {t(
                  "В полноэкранном режиме видны текущая и следующая дисциплины, ставки и прогресс раздач.",
                )}
              </li>
            </ul>

            <h3 className="mt-5 font-semibold text-[var(--ru-color-text)]">
              {t("Настройки, сброс и история")}
            </h3>
            <p className={paragraphClass}>
              {t(
                "В настройках можно выбрать пресет, задать количество игроков, число кругов на уровне, частоту и длительность перерывов, отредактировать последовательность Small Bet и установить процент Bring-in для дисциплин, где он используется. Big Bet рассчитывается автоматически. Применение новой структуры и сброс текущего турнира требуют подтверждения, потому что обнуляют игровой прогресс.",
              )}
            </p>
            <p className={`${paragraphClass} mt-3`}>
              {t(
                "Завершённые турниры попадают в историю со сводкой и статистикой дисциплин. Прогресс, история и настройки H.O.R.S.E. сохраняются отдельно от классического таймера в текущем браузере.",
              )}
            </p>
          </section>

          <section id="other" className={sectionClass}>
            <h2 className={headingClass}>{t("Инструменты и данные")}</h2>
            <div className="grid gap-3 md:grid-cols-3">
              <div className="rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-4">
                <h3 className="font-semibold text-[var(--ru-color-text)]">
                  {t("Контакты и обратная связь")}
                </h3>
                <p className="mt-2 text-sm leading-6 text-[var(--ru-color-text-muted)]">
                  {t(
                    "Репозиторий проекта, вопросы, сообщения об ошибках и предложения.",
                  )}
                </p>
                <Link
                  href="/contacts"
                  className="mt-3 inline-block text-sm font-bold text-[var(--ru-color-accent)] hover:underline"
                >
                  {t("Открыть контакты →")}
                </Link>
              </div>
              <div className="rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-4">
                <h3 className="font-semibold text-[var(--ru-color-text)]">
                  {t("Инструменты")}
                </h3>
                <p className="mt-2 text-sm leading-6 text-[var(--ru-color-text-muted)]">
                  {t("Калькулятор ICM и расчёт разделения мелких фишек.")}
                </p>
                <Link
                  href="/tools"
                  className="mt-3 inline-block text-sm font-bold text-[var(--ru-color-accent)] hover:underline"
                >
                  {t("Открыть инструменты →")}
                </Link>
              </div>
              <div className="rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-4">
                <h3 className="font-semibold text-[var(--ru-color-text)]">
                  {t("Данные и резервные копии")}
                </h3>
                <p className="mt-2 text-sm leading-6 text-[var(--ru-color-text-muted)]">
                  {t("Сохранение и восстановление данных приложения.")}
                </p>
                <Link
                  href="/backup"
                  className="mt-3 inline-block text-sm font-bold text-[var(--ru-color-accent)] hover:underline"
                >
                  {t("Открыть раздел →")}
                </Link>
              </div>
            </div>
          </section>

          <section id="app-build" className={sectionClass}>
            <h2 className={headingClass}>{t("Версия и сборка")}</h2>
            <p className={paragraphClass}>
              {t(
                "Здесь указаны данные именно той сборки приложения, которая сейчас открыта. Номер коммита ведёт к исходному коду этой версии.",
              )}
            </p>
            <AppBuildDetails />
          </section>

          <p className="px-2 pb-2 text-xs leading-6 text-[var(--ru-color-text-subtle)]">
            {t(
              "Настройки, пресеты и история хранятся локально в браузере и не синхронизируются между устройствами. Эта справка посвящена функциям турнирного менеджера; покерный справочник и правила дисциплин в TWOSEVENCALL не дублируются.",
            )}
          </p>
        </main>
      </div>
      <Footer />
    </div>
  );
}
