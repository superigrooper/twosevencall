import type { Navigation } from "@/types/poker";

export const navigation: Navigation[] = [
  {
    title: "Мои турниры",
    desc: "Создавайте турниры, ведите участников и взносы, управляйте блайндами, выплатами и итогами.",
    path: "/tournaments",
    color: "hover:border-[#e94560]",
  },
  {
    title: "Быстрая игра",
    desc: "Запустите классический таймер блайндов, анте и перерывов.",
    path: "/timer",
    color: "hover:border-[#e94560]",
  },
  {
    title: "H.O.R.S.E.",
    desc: "Отдельный режим на пять дисциплин, раздачи и структуру лимитов.",
    path: "/horse",
    color: "hover:border-violet-500",
  },
  {
    title: "Инструменты",
    desc: "Калькулятор ICM и расчёт разделения мелких фишек.",
    path: "/tools",
    color: "hover:border-[#e94560]",
  },
  {
    title: "О приложении",
    desc: "Руководство по турнирному менеджеру, режимам игры, настройкам и данным.",
    path: "/guide",
    color: "hover:border-[#e94560]",
  },
  {
    title: "Данные и резервные копии",
    desc: "Сохраните настройки и турниры в файл или восстановите их.",
    path: "/backup",
    color: "hover:border-[#e94560]",
  },
  {
    title: "Контакты",
    desc: "Репозиторий проекта, вопросы, сообщения об ошибках и предложения.",
    path: "/contacts",
    color: "hover:border-[#e94560]",
  },
];
