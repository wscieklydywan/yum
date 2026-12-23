import Image from 'next/image'
import { ArrowRight, Clock, MapPin, Star } from 'lucide-react'
import type { CSSProperties, ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { BrandLogo, type LogoVariant } from './brand-logo'

// Every size inside a template is expressed in cqw (percent of the card width),
// so the post keeps identical proportions on a phone, a tablet and the exported poster.

const INK = '#141110'
const GOLD = '#f1c572'

function starburstPolygon(points = 22, inner = 0.82) {
  const coords: string[] = []
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? 50 : 50 * inner
    const a = (Math.PI * i) / points - Math.PI / 2
    coords.push(`${(50 + r * Math.cos(a)).toFixed(2)}% ${(50 + r * Math.sin(a)).toFixed(2)}%`)
  }
  return `polygon(${coords.join(',')})`
}

const STARBURST = starburstPolygon()

function Cta({ children, tone = 'red' }: { children: ReactNode; tone?: 'red' | 'ink' | 'white' }) {
  const tones = {
    red: 'bg-[#d71f16] text-white',
    ink: 'bg-[#141110] text-white',
    white: 'bg-white text-[#141110]',
  }
  return (
    <span className={cn('inline-flex items-center gap-[2cqw] self-start whitespace-nowrap rounded-full px-[5cqw] py-[2.6cqw] text-[4.2cqw] font-black uppercase leading-none tracking-wide shadow-[0_1.5cqw_3cqw_rgba(0,0,0,0.25)]', tones[tone])}>
      {children}
      <ArrowRight className="size-[4.6cqw]" aria-hidden="true" />
    </span>
  )
}

function Frame({ className, style, children }: { className?: string; style?: CSSProperties; children: ReactNode }) {
  return (
    <div style={style} className={cn('relative isolate flex aspect-[4/5] w-full flex-col overflow-hidden rounded-[5cqw] shadow-[0_10px_30px_-12px_rgba(20,17,16,0.45)]', className)}>
      {children}
    </div>
  )
}

function Logo({ variant, className }: { variant: LogoVariant; className?: string }) {
  return <BrandLogo variant={variant} className={cn('w-[24cqw]', className)} cityClassName="text-[2.4cqw]" />
}

function Starburst({ children, className, color = GOLD }: { children: ReactNode; className?: string; color?: string }) {
  return (
    <div
      className={cn('absolute grid place-items-center text-center', className)}
      style={{ clipPath: STARBURST, backgroundColor: color }}
    >
      {children}
    </div>
  )
}

function Photo({ src, className, imgClassName, sizes = '(min-width: 1280px) 18vw, 50vw' }: { src: string; className?: string; imgClassName?: string; sizes?: string }) {
  return (
    <div aria-hidden="true" className={cn('absolute overflow-hidden', className)}>
      <Image src={src} alt="" fill sizes={sizes} className={cn('object-cover', imgClassName)} />
    </div>
  )
}

const Checker = ({ className, color = INK }: { className?: string; color?: string }) => (
  <div
    aria-hidden="true"
    className={cn('absolute inset-x-0 h-[4.5cqw]', className)}
    style={{ backgroundImage: `repeating-conic-gradient(${color} 0% 25%, transparent 0% 50%)`, backgroundSize: '4.5cqw 4.5cqw' }}
  />
)

const Grain = () => (
  <div
    aria-hidden="true"
    className="pointer-events-none absolute inset-0 opacity-[0.07] mix-blend-overlay"
    style={{ backgroundImage: 'radial-gradient(#fff 0.6px, transparent 0.6px)', backgroundSize: '1.6cqw 1.6cqw' }}
  />
)

const FooterBar = ({ dark, children }: { dark?: boolean; children?: ReactNode }) => (
  <div className={cn('relative z-10 flex items-center justify-between gap-[2cqw] text-[2.9cqw] font-bold uppercase tracking-[0.12em]', dark ? 'text-white/75' : 'text-[#141110]/70')}>
    {children ?? (
      <>
        <span>yummyrybnik.pl</span>
        <span className="flex items-center gap-[1cqw]"><MapPin className="size-[3cqw]" aria-hidden="true" />Rybnik</span>
      </>
    )}
  </div>
)

export const brandTemplates: { title: string; hint: string; render: () => ReactNode }[] = [
  {
    title: 'Post produktowy',
    hint: 'ciemny, premium, zdjęcie na całość',
    render: () => (
      <Frame className="bg-[#141110] text-white">
        <Photo src="/images/bbq-bacon.webp" className="inset-0" imgClassName="scale-110 object-[60%_40%]" />
        <div aria-hidden="true" className="absolute inset-0" style={{ background: `linear-gradient(180deg, ${INK}b3 0%, transparent 25%, transparent 50%, ${INK}f2 80%, ${INK} 100%)` }} />
        <Grain />
        <div className="relative z-10 flex h-full flex-col p-[6cqw]">
          <div className="flex items-start justify-between">
            <Logo variant="white" />
            <span className="rounded-full border border-white/40 bg-[#141110]/40 px-[3cqw] py-[1.4cqw] text-[2.8cqw] font-black uppercase tracking-[0.18em]">Bestseller</span>
          </div>
          <Starburst className="right-[6cqw] top-[24cqw] size-[23cqw] rotate-12 drop-shadow-xl">
            <span className="flex flex-col items-center leading-none text-[#141110]">
              <span className="text-[3cqw] font-black uppercase">od</span>
              <span className="text-[7.5cqw] font-black italic tracking-tight">34 zł</span>
            </span>
          </Starburst>
          <div className="mt-auto flex flex-col gap-[3cqw]">
            <p className="font-script text-[8cqw] leading-none text-[#f1c572] [text-shadow:0_0.5cqw_2cqw_rgba(0,0,0,0.6)]">BBQ Bacon</p>
            <p className="text-[10cqw] font-black uppercase italic leading-[0.9] tracking-tight">
              Burger, który<br />robi <span className="text-[#d71f16]">dzień.</span>
            </p>
            <div className="mt-[1cqw]"><Cta>Zamów teraz</Cta></div>
          </div>
        </div>
      </Frame>
    ),
  },
  {
    title: 'Nowość',
    hint: 'jasny, świeży, plakatowy',
    render: () => (
      <Frame className="bg-[#f7f6f4] text-[#141110]">
        <p aria-hidden="true" className="absolute -left-[3cqw] top-[22cqw] select-none whitespace-nowrap text-[30cqw] font-black uppercase italic leading-none tracking-tighter text-transparent [-webkit-text-stroke:0.35cqw_#d71f16] opacity-25">
          New
        </p>
        <div aria-hidden="true" className="absolute -bottom-[16cqw] -right-[18cqw] size-[88cqw] rounded-full bg-[#d71f16]" />
        <Photo src="/images/classic.webp" className="-bottom-[8cqw] -right-[10cqw] size-[74cqw] rounded-full ring-[2.2cqw] ring-[#f7f6f4]" sizes="(min-width: 1280px) 14vw, 40vw" />
        <Starburst className="right-[6cqw] top-[6cqw] size-[22cqw] rotate-12">
          <span className="text-[4cqw] font-black uppercase italic leading-[0.95] text-[#141110]">Nowość<br /><span className="text-[3cqw]">w menu</span></span>
        </Starburst>
        <div className="relative z-10 flex h-full flex-col p-[6cqw]">
          <Logo variant="red" className="text-[#141110]" />
          <p className="mt-[6cqw] text-[12cqw] font-black uppercase italic leading-[0.88] tracking-tight">Nowy<br />smak!</p>
          <p className="font-script text-[8.5cqw] leading-tight text-[#d71f16]">Cheese&amp;Co</p>
          <p className="mt-[1cqw] max-w-[38%] text-[3.4cqw] font-medium leading-snug text-[#66605b]">Wołowina, cheddar, pikle i nasz sos firmowy.</p>
          <div className="mt-auto"><Cta tone="ink">Sprawdź</Cta></div>
        </div>
      </Frame>
    ),
  },
  {
    title: 'Promocja',
    hint: 'energetyczny, wyróżniający',
    render: () => (
      <Frame className="bg-[#d71f16] text-white">
        <div aria-hidden="true" className="absolute inset-0 opacity-[0.12]" style={{ backgroundImage: 'repeating-linear-gradient(135deg, #fff 0 2.5cqw, transparent 2.5cqw 7cqw)' }} />
        <div className="absolute inset-x-[7cqw] bottom-[10cqw] top-[64cqw] rotate-[-3deg] rounded-[3cqw] bg-white p-[2cqw] shadow-[0_3cqw_6cqw_rgba(0,0,0,0.35)]">
          <div className="relative size-full overflow-hidden rounded-[2cqw]">
            <Image src="/images/combo.webp" alt="" fill sizes="(min-width: 1280px) 16vw, 45vw" className="object-cover" aria-hidden="true" />
          </div>
        </div>
        <Starburst className="right-[4cqw] top-[50cqw] size-[28cqw] rotate-12 drop-shadow-xl">
          <span className="flex flex-col items-center leading-none text-[#141110]">
            <span className="text-[3cqw] font-black uppercase tracking-wider">tylko</span>
            <span className="text-[8cqw] font-black italic tracking-tight">49,90</span>
            <span className="text-[3.4cqw] font-black uppercase">zł</span>
          </span>
        </Starburst>
        <div className="relative z-10 flex h-full flex-col p-[6cqw]">
          <div className="flex items-start justify-between">
            <Logo variant="white" />
            <span className="rotate-3 rounded-[1.5cqw] bg-[#141110] px-[3cqw] py-[1.4cqw] text-[2.8cqw] font-black uppercase tracking-[0.16em]">Pt – Nd</span>
          </div>
          <p className="mt-[5cqw] text-[3.4cqw] font-black uppercase tracking-[0.22em] text-[#f1c572]">Weekendowy zestaw</p>
          <p className="text-[10.5cqw] font-black uppercase italic leading-[0.88] tracking-tight">2 burgery<br />+ frytki</p>
          <p className="mt-[1.5cqw] font-script text-[6cqw] leading-none">dla dwojga</p>
        </div>
        <Checker className="bottom-0" color="#fff" />
      </Frame>
    ),
  },
  {
    title: 'Informacja',
    hint: 'czytelny, uporządkowany',
    render: () => (
      <Frame className="bg-white text-[#141110]">
        <Photo src="/images/about-interior.webp" className="inset-x-0 top-0 h-[46%]" />
        <div aria-hidden="true" className="absolute inset-x-0 top-0 h-[46%] bg-gradient-to-b from-[#141110]/70 via-[#141110]/20 to-[#141110]/60" />
        <div className="relative z-10 flex h-full flex-col p-[6cqw]">
          <div className="flex items-start justify-between text-white">
            <Logo variant="white" />
            <Clock className="size-[8cqw]" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <p className="mt-[10cqw] text-[10.5cqw] font-black uppercase italic leading-[0.88] tracking-tight text-white">Godziny<br />otwarcia</p>
          <div className="mt-[4cqw] flex flex-col rounded-[3.5cqw] bg-white p-[4.5cqw] shadow-[0_2cqw_6cqw_rgba(20,17,16,0.18)] ring-1 ring-[#e2dfdb]">
            {[['Pn – Czw', '11:00 – 22:00'], ['Pt – Sob', '11:00 – 23:00'], ['Niedziela', '12:00 – 22:00']].map(([d, h], i) => (
              <div key={d} className={cn('flex items-baseline justify-between gap-[2cqw] py-[2cqw] text-[4.2cqw]', i > 0 && 'border-t border-dashed border-[#e2dfdb]')}>
                <span className="font-bold">{d}</span>
                <span className="font-black tabular-nums text-[#d71f16]">{h}</span>
              </div>
            ))}
          </div>
          <div className="mt-auto pb-[3cqw]"><FooterBar /></div>
        </div>
        <Checker className="bottom-0" />
      </Frame>
    ),
  },
  {
    title: 'Menu / oferta',
    hint: 'katalogowy, z cenami',
    render: () => (
      <Frame className="bg-[#141110] text-white">
        <Grain />
        <div className="relative z-10 flex h-full flex-col p-[6cqw]">
          <div className="flex items-start justify-between">
            <Logo variant="red" />
            <span className="font-script text-[6cqw] leading-none text-[#f1c572]">Smacznego!</span>
          </div>
          <p className="mt-[4cqw] text-[9cqw] font-black uppercase italic leading-[0.9] tracking-tight">
            Poznaj nasze <span className="text-[#d71f16]">menu</span>
          </p>
          <ul className="mt-[4cqw] grid grid-cols-2 gap-[2.5cqw]">
            {[
              ['/images/classic.webp', 'Classic', '29'],
              ['/images/spicy-jalapeno.webp', 'Jalapeño', '33'],
              ['/images/truflowy.webp', 'Truflowy', '36'],
              ['/images/fries.webp', 'Frytki', '12'],
            ].map(([src, name, price]) => (
              <li key={name} className="relative aspect-[16/11] overflow-hidden rounded-[3cqw] bg-white/5 ring-1 ring-white/10">
                <Image src={src} alt="" fill sizes="(min-width: 1280px) 8vw, 22vw" className="object-cover" aria-hidden="true" />
                <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-[#141110] via-[#141110]/10 to-transparent" />
                <div className="absolute inset-x-[2.5cqw] bottom-[2cqw] flex items-end justify-between gap-[1cqw]">
                  <span className="text-[3.6cqw] font-black uppercase italic leading-none">{name}</span>
                  <span className="rounded-full bg-[#f1c572] px-[1.8cqw] py-[0.8cqw] text-[3cqw] font-black leading-none text-[#141110]">{price} zł</span>
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-auto flex items-center justify-between">
            <Cta>Zobacz menu</Cta>
            <span className="text-[2.9cqw] font-bold uppercase tracking-[0.12em] text-white/60">yummyrybnik.pl</span>
          </div>
        </div>
      </Frame>
    ),
  },
  {
    title: 'Program lojalnościowy',
    hint: 'lekki, przyjazny, aplikacyjny',
    render: () => (
      <Frame className="bg-[#f1c572] text-[#141110]">
        <div aria-hidden="true" className="absolute inset-0 opacity-40" style={{ backgroundImage: `radial-gradient(circle at 85% 20%, #fff 0, transparent 45%)` }} />
        <Photo src="/images/perk-burger.webp" className="-bottom-[6cqw] -right-[14cqw] size-[62cqw] rounded-full ring-[2cqw] ring-white/60" sizes="(min-width: 1280px) 13vw, 38vw" />
        <div className="relative z-10 flex h-full flex-col p-[6cqw]">
          <Logo variant="red" className="text-[#141110]" />
          <p className="mt-[6cqw] text-[12cqw] font-black uppercase italic leading-[0.86] tracking-tight">Yummy</p>
          <p className="-mt-[1cqw] font-script text-[13cqw] leading-none text-[#d71f16]">Club</p>
          <div className="mt-[4cqw] flex w-[62%] -rotate-2 flex-col gap-[2cqw] rounded-[3.5cqw] bg-[#141110] p-[4cqw] text-white shadow-[0_2.5cqw_5cqw_rgba(20,17,16,0.35)]">
            <div className="flex items-center justify-between text-[2.8cqw] font-bold uppercase tracking-[0.14em] text-white/70">
              <span>Twoje Stars</span>
              <span className="text-[#f1c572]">7 / 10</span>
            </div>
            <div className="flex gap-[1.2cqw]" aria-hidden="true">
              {Array.from({ length: 10 }, (_, i) => (
                <Star key={i} className={cn('size-[3.6cqw]', i < 7 ? 'fill-[#f1c572] text-[#f1c572]' : 'text-white/30')} />
              ))}
            </div>
            <p className="text-[3.2cqw] font-bold leading-tight">Jeszcze 3 i burger gratis!</p>
          </div>
          <div className="mt-auto"><Cta tone="red">Dołącz za darmo</Cta></div>
        </div>
      </Frame>
    ),
  },
]

export function BrandPostTemplates({ className }: { className?: string }) {
  return (
    <ul className={cn('grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 2xl:grid-cols-6', className)}>
      {brandTemplates.map((t) => (
        <li key={t.title} className="@container flex min-w-0 flex-col gap-2.5">
          {t.render()}
          <div className="text-center">
            <p className="text-xs font-black uppercase tracking-wide text-zinc-900">{t.title}</p>
            <p className="text-[11px] text-zinc-500">{t.hint}</p>
          </div>
        </li>
      ))}
    </ul>
  )
}
