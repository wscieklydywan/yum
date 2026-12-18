import { BarChart3, BellRing, Building2, Calculator, CalendarClock, ChefHat, Megaphone, PackageCheck, Timer, TrendingUp, UserSearch, Coins, Crown, Disc3, Gift, HandCoins, Info, LayoutDashboard, LayoutTemplate, Palette, Percent, QrCode, Sandwich, Star, TicketPercent, TreePine, Undo2, Users, Wallet, type LucideIcon } from 'lucide-react'

export type MarketingItem = { id: string; label: string; hint: string; icon: LucideIcon }
export type MarketingSection = { id: string; label: string; items: MarketingItem[] }

export const MARKETING_VIEW_KEY = 'marketingView'

export const marketingSections: MarketingSection[] = [
  {
    id: 'start',
    label: 'Start',
    items: [
      { id: 'overview', label: 'Pulpit', hint: 'Najważniejsze liczby i skróty', icon: LayoutDashboard },
      { id: 'stats', label: 'Statystyki', hint: 'Obrót, powroty, zdrowie klubu i Stars', icon: BarChart3 },
      { id: 'overview-budget', label: 'Budżet i koszty', hint: 'Ile kosztują rabaty, nagrody i koło, limity', icon: Wallet },
    ],
  },
  {
    id: 'profit',
    label: 'Zysk i analityka',
    items: [
      { id: 'profit', label: 'Zysk i sprzedaż', hint: 'Przychód, rabaty, koszt surowców, kanały i produkty', icon: TrendingUp },
      { id: 'costs', label: 'Koszty i receptury', hint: 'Składniki, gramatury, opakowania i marża produktów', icon: ChefHat },
      { id: 'margins', label: 'Marże i ceny', hint: 'Średnia marża, cel dla menu i zmiana cen', icon: Percent },
      { id: 'burger-builder', label: 'Konfigurator burgerów', hint: 'Klient składa własnego burgera – opcje i ceny', icon: Sandwich },
      { id: 'fixed-costs', label: 'Koszty stałe', hint: 'Pensje, czynsz, prąd – nieobowiązkowe, dla zysku na czysto', icon: Building2 },
      { id: 'campaigns', label: 'Kampanie reklamowe', hint: 'Wydatki Meta/Google, UTM, ROAS i koszt zamówienia', icon: Megaphone },
      { id: 'customer-analytics', label: 'Analiza klientów', hint: 'Nowi, powracający, częstotliwość i segmenty', icon: UserSearch },
      { id: 'operations', label: 'Operacje', hint: 'Czasy przygotowania, opóźnienia i anulowania', icon: Timer },
    ],
  },
  {
    id: 'club',
    label: 'Yummy Club',
    items: [
      { id: 'club-tiers', label: 'Poziomy i rabaty', hint: 'Progi Stars i rabat na każdym poziomie', icon: Crown },
      { id: 'club-rate', label: 'Przelicznik Stars', hint: 'Ile Stars za każdą wydaną złotówkę', icon: Coins },
      { id: 'club-rewards', label: 'Nagrody za Stars', hint: 'Co klienci mogą wymienić i za ile', icon: Star },
      { id: 'club-points-payment', label: 'Płacenie punktami', hint: 'Ile złotych obniża 1 Star w koszyku', icon: HandCoins },
      { id: 'club-engagement', label: 'Zgody i zasięg', hint: 'Zgody na maile, powiadomienia, udostępnienia na FB', icon: Megaphone },
      { id: 'club-push', label: 'Powiadomienia push', hint: 'Wysyłaj promocje i nowości na telefony klientów', icon: BellRing },
    ],
  },
  {
    id: 'customers',
    label: 'Klienci',
    items: [
      { id: 'club-customers', label: 'Baza klientów', hint: 'Szukaj, sprawdzaj saldo, dodawaj Stars', icon: Users },
      { id: 'club-recovery', label: 'Stare punkty', hint: 'Przeniesienie punktów ze starej aplikacji', icon: Undo2 },
    ],
  },
  {
    id: 'discounts',
    label: 'Promocje i kody',
    items: [
      { id: 'promotions', label: 'Promocje', hint: 'Obniżki cen w menu w wybranych terminach', icon: CalendarClock },
      { id: 'codes', label: 'Kody rabatowe', hint: 'Kody do wpisania przy zamówieniu', icon: TicketPercent },
      { id: 'promo-calculator', label: 'Opłacalność promocji', hint: 'Sprawdź marżę, zanim dodasz rabat lub zestaw', icon: Calculator },
    ],
  },
  {
    id: 'games',
    label: 'Gry i wydarzenia',
    items: [
      { id: 'christmas', label: 'Święta: gra i zadania', hint: 'Świąteczny Burger, zadania, nagrody i wyniki', icon: TreePine },
      { id: 'christmas-economics', label: 'Kampania świąteczna', hint: 'Ile wydaliście, ile zarobiliście i czy się opłaca', icon: HandCoins },
      { id: 'wheel', label: 'Koło fortuny', hint: 'Codzienne zakręcenie i pula nagród', icon: Disc3 },
      { id: 'advent', label: 'Kalendarz adwentowy', hint: 'Niespodzianka na każdy dzień grudnia', icon: Gift },
    ],
  },
  {
    id: 'homepage',
    label: 'Zawartość aplikacji',
    items: [
      { id: 'home-slides', label: 'Slider i burger tygodnia', hint: 'Co klienci widzą na starcie aplikacji', icon: LayoutTemplate },
      { id: 'catering', label: 'Rezerwacje cateringu', hint: 'Zgłoszenia na Party Box, Business Box i Sylwestra', icon: PackageCheck },
      { id: 'about', label: 'Strona „O nas”', hint: 'Historia, teksty i zdjęcia na stronie /o-nas', icon: Info },
      { id: 'install-qr', label: 'Kod QR instalacji', hint: 'Kod do druku i licznik skanowań', icon: QrCode },
    ],
  },
  {
    id: 'brand',
    label: 'Marka',
    items: [
      { id: 'brand-identity', label: 'Identyfikacja wizualna', hint: 'Logo, kolory, czcionki i szablony postów', icon: Palette },
    ],
  },
]

export const marketingItems = marketingSections.flatMap((section) => section.items.map((item) => ({ ...item, section })))
