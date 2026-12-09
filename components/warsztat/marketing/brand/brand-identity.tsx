'use client'

import Image from 'next/image'
import { useEffect, useState, type ReactNode } from 'react'
import {
  ArrowRight, Bike, Check, Copy, CupSoda, Gift, Maximize2, Minimize2, Hand, Image as ImageIcon, Layers, MapPin, Sandwich, Sparkles, Square, Utensils, Waves,
} from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { BrandLogo, type LogoVariant } from './brand-logo'
import { BrandPostTemplates } from './brand-post-templates'
import { BrandExportButtons } from './brand-export'

const colors = [
  { name: 'Yummy Red', hex: '#D71F16', use: 'Logo, CTA, promocje, wyróżnienia', dark: true },
  { name: 'Ink Black', hex: '#141110', use: 'Ciemne tła, nagłówki, kontrast', dark: true },
  { name: 'Cream', hex: '#F7F6F4', use: 'Jasne tła, lekkość', dark: false },
  { name: 'Club Gold', hex: '#F1C572', use: 'Yummy Club, ceny, akcenty', dark: false },
  { name: 'Stone', hex: '#66605B', use: 'Teksty pomocnicze, opisy', dark: true },
  { name: 'Line', hex: '#E2DFDB', use: 'Ramki, separatory, porządek', dark: false },
]

const logoVariants: { variant: LogoVariant; bg: string; label: string }[] = [
  { variant: 'red', bg: 'bg-white ring-1 ring-zinc-200', label: 'Podstawowe – na jasnym tle' },
  { variant: 'black', bg: 'bg-[#F7F6F4] ring-1 ring-zinc-200', label: 'Jednokolorowe – druk, pieczątki' },
  { variant: 'white', bg: 'bg-[#141110]', label: 'Negatyw – na ciemnym tle' },
  { variant: 'white', bg: 'bg-[#D71F16]', label: 'Negatyw – na czerwonym tle' },
]

const styleTraits = [
  { icon: ImageIcon, label: 'Duże, apetyczne zdjęcia' },
  { icon: Layers, label: 'Wyraźna hierarchia' },
  { icon: Square, label: 'Zróżnicowane tła' },
  { icon: Sparkles, label: 'Akcenty i formy' },
  { icon: Waves, label: 'Charakterystyczne wzory' },
  { icon: Hand, label: 'Odręczny akcent (Kaushan)' },
]

const systemIcons = [Sandwich, Utensils, CupSoda, MapPin, Bike, Gift]

const rules = [
  'Różnicuj tła: ciemne, jasne i czerwone – nie rób trzech postów z rzędu na tym samym.',
  'Nagłówki zawsze Archivo Black, wielkie litery, kursywa. Maks. 5–6 słów.',
  'Kaushan Script tylko na 1–2 słowa akcentu (np. „Club”, „Smacznego!”), nigdy na całe zdanie.',
  'Jeden post = jedno przesłanie i jeden przycisk CTA.',
  'Logo w lewym górnym rogu, z marginesem min. wysokości litery „Y”.',
  'Nie zmieniaj kolorów logo, nie rozciągaj go i nie dodawaj cieni.',
  'Zdjęcie jedzenia zajmuje min. 40% grafiki i musi być ostre i apetyczne.',
]

function Section({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section aria-label={title} className={cn('flex flex-col gap-4', className)}>
      <h3 className="text-xs font-black uppercase tracking-[0.14em] text-zinc-900">{title}</h3>
      {children}
    </section>
  )
}

function ColorSwatch({ name, hex, use, dark }: (typeof colors)[number]) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    await navigator.clipboard.writeText(hex)
    setCopied(true)
    toast.success(`Skopiowano ${hex}`)
    setTimeout(() => setCopied(false), 1500)
  }
  return (
    <button type="button" onClick={copy} className="group flex flex-col gap-2 text-left focus-visible:outline-none" aria-label={`Kopiuj kolor ${name} ${hex}`}>
      <span
        className={cn(
          'flex aspect-[3/2] w-full items-end justify-end rounded-xl p-2 ring-1 ring-black/5 transition-transform group-hover:-translate-y-0.5 group-focus-visible:ring-2 group-focus-visible:ring-primary',
          dark ? 'text-white/80' : 'text-zinc-500',
        )}
        style={{ backgroundColor: hex }}
      >
        {copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden="true" />}
      </span>
      <span className="flex flex-col">
        <span className="text-sm font-bold text-zinc-900">{name}</span>
        <span className="font-mono text-xs text-zinc-600">{hex}</span>
        <span className="mt-0.5 text-[11px] leading-snug text-zinc-500">{use}</span>
      </span>
    </button>
  )
}

export function BrandIdentity() {
  const [fullscreen, setFullscreen] = useState(false)

  useEffect(() => {
    if (!fullscreen) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setFullscreen(false) }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKey)
    }
  }, [fullscreen])

  return (
    <div
      role={fullscreen ? 'dialog' : undefined}
      aria-modal={fullscreen || undefined}
      aria-label={fullscreen ? 'Identyfikacja wizualna – pełny ekran' : undefined}
      className={cn(fullscreen && 'fixed inset-0 z-[100] overflow-y-auto bg-white')}
    >
      <div className={cn('flex flex-col gap-4', fullscreen && 'mx-auto max-w-[1600px] p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-8')}>
        <div className={cn('flex flex-wrap items-center justify-end gap-2', fullscreen && 'sticky top-0 z-10 -mx-4 bg-white/90 px-4 py-2 backdrop-blur sm:-mx-8 sm:px-8')}>
          <p className="mr-auto text-xs text-zinc-500">Pobierz całość jako plik, żeby wysłać ją grafikowi lub drukarni.</p>
          <BrandExportButtons />
          <button
            type="button"
            onClick={() => setFullscreen((v) => !v)}
            className="inline-flex h-9 items-center gap-2 rounded-full bg-[#141110] px-4 text-xs font-bold text-white hover:bg-black"
          >
            {fullscreen ? <Minimize2 className="size-4" aria-hidden="true" /> : <Maximize2 className="size-4" aria-hidden="true" />}
            {fullscreen ? 'Zamknij' : 'Pełny ekran'}
          </button>
        </div>
        <BrandIdentityContent />
      </div>
    </div>
  )
}

export function BrandIdentityContent() {
  return (
    <div className="flex flex-col gap-8">
      <header className="relative overflow-hidden rounded-2xl bg-[#F7F6F4]">
        <div className="grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_minmax(0,1fr)]">
          <div className="flex items-center justify-center bg-[#D71F16] px-8 py-10 md:rounded-br-[3rem]">
            <BrandLogo variant="white" className="w-44" cityClassName="text-sm" />
          </div>
          <div className="flex flex-col justify-center gap-2 p-6">
            <h4 className="text-3xl font-black uppercase italic leading-none tracking-tight text-[#141110] sm:text-4xl">Identyfikacja wizualna</h4>
            <p className="font-script text-3xl text-[#D71F16]">Yummy Rybnik</p>
            <p className="max-w-md text-pretty text-sm leading-relaxed text-zinc-600">
              Jeden spójny system marki do postów, relacji, kampanii i druku. Trzymaj się kolorów, czcionek i szablonów poniżej – wtedy każda grafika wygląda jak Yummy.
            </p>
          </div>
          <div className="relative hidden min-h-48 md:block">
            <Image src="/images/hero-burger.webp" alt="Burger Yummy" fill sizes="(min-width: 768px) 30vw, 0px" className="object-cover" />
          </div>
        </div>
      </header>

      <div className="grid gap-8 lg:grid-cols-2 2xl:grid-cols-[1fr_1.4fr_1fr]">
        <Section title="Warianty logo">
          <ul className="grid grid-cols-2 gap-3">
            {logoVariants.map((l) => (
              <li key={l.label} className="flex flex-col gap-1.5">
                <div className={cn('flex aspect-[3/2] items-center justify-center rounded-xl p-4', l.bg)}>
                  <BrandLogo variant={l.variant} className={cn('w-24', l.variant === 'red' && 'text-[#141110]')} />
                </div>
                <p className="text-[11px] leading-snug text-zinc-500">{l.label}</p>
              </li>
            ))}
          </ul>
        </Section>

        <Section title="Paleta kolorów" className="lg:col-span-1">
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-6 lg:grid-cols-3 2xl:grid-cols-6">
            {colors.map((c) => <ColorSwatch key={c.hex} {...c} />)}
          </div>
          <p className="text-[11px] text-zinc-500">Kliknij kolor, aby skopiować kod HEX.</p>
        </Section>

        <Section title="Typografia" className="lg:col-span-2 2xl:col-span-1">
          <div className="grid grid-cols-3 gap-3 [&_p:first-child]:text-4xl sm:[&_p:first-child]:text-5xl">
            <div className="flex flex-col gap-1">
              <p className="text-5xl font-black italic leading-none text-[#141110]">Aa</p>
              <p className="text-sm font-bold text-zinc-900">Archivo Black</p>
              <p className="text-[11px] leading-snug text-zinc-500">Nagłówki – waga 900, WIELKIE LITERY, kursywa</p>
            </div>
            <div className="flex flex-col gap-1">
              <p className="font-script text-5xl leading-none text-[#D71F16]">Aa</p>
              <p className="text-sm font-bold text-zinc-900">Kaushan Script</p>
              <p className="text-[11px] leading-snug text-zinc-500">Akcent odręczny – 1–2 słowa, w kolorze czerwonym</p>
            </div>
            <div className="flex flex-col gap-1">
              <p className="text-5xl font-normal leading-none text-[#141110]">Aa</p>
              <p className="text-sm font-bold text-zinc-900">Archivo</p>
              <p className="text-[11px] leading-snug text-zinc-500">Teksty, opisy, ceny – waga 400–700</p>
            </div>
          </div>
          <p className="text-[11px] text-zinc-500">
            Obie czcionki są darmowe w Google Fonts – w Canvie wyszukaj „Archivo Black”, „Archivo” i „Kaushan Script”.
          </p>
        </Section>
      </div>

      <div className="flex flex-col gap-4 border-t border-zinc-200 pt-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h3 className="text-xs font-black uppercase tracking-[0.14em] text-zinc-900">Styl graficzny – różnorodne, spójne formaty</h3>
          <ul className="flex flex-wrap gap-x-5 gap-y-2">
            {styleTraits.map(({ icon: Icon, label }) => (
              <li key={label} className="flex items-center gap-1.5 text-xs text-zinc-600">
                <Icon className="size-4 text-zinc-900" aria-hidden="true" />
                {label}
              </li>
            ))}
          </ul>
        </div>
        <BrandPostTemplates />
      </div>

      <div className="grid gap-8 border-t border-zinc-200 pt-6 md:grid-cols-2 2xl:grid-cols-4">
        <Section title="Elementy systemu">
          <ul className="flex flex-wrap gap-4" aria-label="Ikony marki">
            {systemIcons.map((Icon, i) => (
              <li key={i}><Icon className="size-9 text-[#D71F16]" strokeWidth={1.75} aria-hidden="true" /></li>
            ))}
          </ul>
          <p className="text-[11px] text-zinc-500">Ikony liniowe (Lucide), grubość 1,75, w kolorze Yummy Red lub Ink Black.</p>
        </Section>

        <Section title="Wzory i tekstury">
          <div className="grid grid-cols-3 gap-3">
            <div className="aspect-square rounded-lg" style={{ backgroundImage: 'repeating-conic-gradient(#141110 0% 25%, #fff 0% 50%)', backgroundSize: '20px 20px' }} aria-label="Szachownica" role="img" />
            <div className="aspect-square rounded-lg" style={{ backgroundImage: 'repeating-linear-gradient(135deg, #D71F16 0 10px, #fff 10px 20px)' }} aria-label="Czerwone paski" role="img" />
            <div className="aspect-square rounded-lg bg-[#F7F6F4]" style={{ backgroundImage: 'radial-gradient(circle at center, transparent 0 6px, #E2DFDB 6px 7px, transparent 7px)', backgroundSize: '18px 18px' }} aria-label="Delikatny wzór" role="img" />
          </div>
          <p className="text-[11px] text-zinc-500">Szachownica jako pasek na dole grafiki, paski w promocjach, delikatny wzór jako tło.</p>
        </Section>

        <Section title="Formy i akcenty">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#D71F16] px-4 py-2 text-xs font-black uppercase text-white">
              CTA <ArrowRight className="size-3.5" aria-hidden="true" />
            </span>
            <span className="-rotate-6 rounded-xl bg-[#F1C572] px-3 py-1.5 text-lg font-black italic text-[#141110]">-20%</span>
            <span className="h-9 w-16 rounded-xl border-2 border-[#F1C572] bg-[#F7F6F4]" aria-hidden="true" />
            <span className="h-9 w-16 rounded-xl bg-[#D71F16]" aria-hidden="true" />
          </div>
          <p className="text-[11px] text-zinc-500">Przyciski zawsze zaokrąglone ze strzałką. Ceny i rabaty na złotej plakietce przechylonej o ok. 6°.</p>
        </Section>

        <Section title="Zasady stosowania">
          <ul className="flex flex-col gap-2">
            {rules.map((r) => (
              <li key={r} className="flex gap-2 text-xs leading-snug text-zinc-700">
                <Check className="mt-0.5 size-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                {r}
              </li>
            ))}
          </ul>
        </Section>
      </div>
    </div>
  )
}
