'use client'

import Image from 'next/image'
import { useState } from 'react'
import { ArrowLeft, ArrowRight, Check, PackageCheck, Phone, Users } from 'lucide-react'
import { Countdown } from './countdown'
import { SectionHeading } from '@/components/yummy/section-heading'
import { ClubSectionHeader } from '@/components/club/club-section-header'
import { ProductPhoto } from '@/components/yummy/product-photo'
import { cn } from '@/lib/utils'
import {
  CATERING_PHONE_DISPLAY,
  CATERING_PHONE_TEL,
  flavors,
  formatPln,
  isPackageAvailable,
  isSylwesterSeason,
  nextNewYearsEve,
  type CateringPackage,
} from '@/lib/catering'
import { useCateringPackages } from '@/lib/use-catering-packages'
import { openBoxChoice, openReservation } from '@/lib/reservation-events'

const steps = [
  { n: '1', title: 'Wybierz box', text: 'Party Box lub większy Business Box.' },
  { n: '2', title: 'Dobierz smaki', text: 'Z 7 mini burgerów z naszego menu.' },
  { n: '3', title: 'Wybierz termin', text: 'Na dzisiaj albo na konkretną datę.' },
]

export function CateringSection({
  packages: initialPackages,
  variant = 'page',
  onBackToMenu,
}: {
  packages?: CateringPackage[]
  variant?: 'page' | 'club'
  onBackToMenu?: () => void
} = {}) {
  const allPackages = useCateringPackages(initialPackages)
  const visiblePackages = allPackages.filter((p) => (p.status ?? 'active') !== 'hidden')
  const hasParty = visiblePackages.some((p) => p.group === 'party')
  const hasBusiness = visiblePackages.some((p) => p.group === 'business')
  const businessHasActive = visiblePackages.some((p) => p.group === 'business' && isPackageAvailable(p))

  const [tab, setTab] = useState<'party' | 'business'>(hasParty ? 'party' : 'business')
  const activeTab = (tab === 'business' && !hasBusiness) ? 'party' : (tab === 'party' && !hasParty) ? 'business' : tab
  const year = nextNewYearsEve().year
  const sylwesterActive = isSylwesterSeason()
  const visible = visiblePackages.filter((p) => p.group === activeTab)
  const inClub = variant === 'club'

  return (
    <section
      id="catering"
      aria-labelledby="catering-title"
      className={inClub ? 'min-w-0 pb-4' : 'mx-auto max-w-7xl px-3 pb-10 pt-5 sm:px-6 sm:pb-16 sm:pt-12 lg:px-8'}
    >
      {inClub ? (
        <div className="flex flex-wrap items-end justify-between gap-3">
          <ClubSectionHeader
            id="catering-title"
            eyebrow={sylwesterActive ? 'Catering & Sylwester' : 'Catering Yummy'}
            title="Impreza u Ciebie"
            description="Party Box możesz zamówić na dzisiaj albo zarezerwować na dowolny termin. Zestawy Business Box przygotowujemy na rezerwację z wyprzedzeniem."
          />
          {onBackToMenu && (
            <button
              type="button"
              onClick={onBackToMenu}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-card px-3.5 text-xs font-bold text-foreground ring-1 ring-border transition-colors hover:bg-muted sm:h-10 sm:px-4 sm:text-sm"
            >
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              Wróć do menu
            </button>
          )}
        </div>
      ) : (
        <SectionHeading
          id="catering-title"
          eyebrow={sylwesterActive ? 'Catering & Sylwester' : 'Catering Yummy'}
          title="Impreza u Ciebie"
          description="Party Box możesz zamówić na dzisiaj albo zarezerwować na dowolny termin. Zestawy Business Box przygotowujemy na rezerwację z wyprzedzeniem."
          className="max-w-3xl [&_h2]:text-[2.15rem] [&_h2]:leading-[1.02] [&_p:first-child]:text-[1.4rem] sm:[&_h2]:text-5xl sm:[&_p:first-child]:text-2xl lg:[&_h2]:text-6xl"
        />
      )}

      {sylwesterActive && (
        <article className="relative mt-5 overflow-hidden rounded-3xl bg-ink text-ink-foreground sm:mt-8 sm:rounded-[2rem]">
        <Image
          src="/images/rewards/snack-party.webp"
          alt="Zestaw cateringowy Yummy z mini burgerami i przekąskami"
          fill
          priority
          sizes="(min-width: 1280px) 1280px, 100vw"
          className="object-cover object-[80%_center] opacity-40 sm:object-right sm:opacity-75"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-ink via-ink/85 to-ink/60 sm:bg-gradient-to-r sm:from-ink sm:via-ink/85 sm:to-ink/20"
        />

        <div className="relative z-10 flex flex-col justify-between gap-5 p-5 sm:min-h-[340px] sm:p-10 lg:flex-row lg:items-end lg:p-12">
          <div className="max-w-xl">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-primary px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white sm:px-3 sm:text-[11px]">
              Sylwester {year} · 31 grudnia
            </span>
            <h3 className="mt-3 text-[1.75rem] font-black leading-[1.04] tracking-tight text-white sm:mt-4 sm:text-5xl">
              Zarezerwuj swój box
              <span className="block text-primary">zanim znikną terminy.</span>
            </h3>
            <p className="mt-2 max-w-md text-xs leading-relaxed text-ink-foreground/80 sm:mt-3.5 sm:text-base">
              Liczba zestawów na Sylwestra jest ograniczona. Zarezerwuj termin online, a oddzwonimy z potwierdzeniem godziny.
            </p>

            <div className="mt-4 sm:hidden">
              <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.16em] text-white/55">Do północy zostało</p>
              <Countdown />
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2 sm:mt-6 sm:gap-3">
              <button
                type="button"
                onClick={() => openReservation({ occasion: 'sylwester', slug: 'party-box' })}
                className="group inline-flex h-10 touch-manipulation items-center gap-2 rounded-full bg-primary pl-4 pr-1 text-xs font-bold text-primary-foreground shadow-lg shadow-primary/30 transition-colors hover:bg-primary/90 sm:h-13 sm:gap-3 sm:pl-6 sm:pr-2 sm:text-base"
              >
                <span>Rezerwuj na Sylwestra</span>
                <span className="grid size-7 place-items-center rounded-full bg-white text-primary transition-transform group-hover:translate-x-0.5 sm:size-9">
                  <ArrowRight className="size-3.5 sm:size-5" aria-hidden="true" />
                </span>
              </button>
              <a
                href={`tel:${CATERING_PHONE_TEL}`}
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-white/10 px-4 text-xs font-semibold text-white ring-1 ring-white/20 backdrop-blur-sm transition-colors hover:bg-white/15 sm:h-13 sm:gap-2 sm:px-5 sm:text-base"
              >
                <Phone className="size-3.5 sm:size-4" aria-hidden="true" /> {CATERING_PHONE_DISPLAY}
              </a>
            </div>
          </div>

          <div className="hidden flex-col items-end sm:flex">
            <p className="mb-1.5 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-white/60">
              <span className="size-1.5 rounded-full bg-primary" aria-hidden="true" />
              Do północy zostało
            </p>
            <Countdown />
          </div>
        </div>
      </article>
      )}

      <ol
        aria-label="Jak zamówić catering"
        className="mt-3.5 grid grid-cols-1 divide-y divide-border/70 rounded-2xl bg-card px-4 ring-1 ring-border/70 sm:mt-4 sm:grid-cols-3 sm:divide-x sm:divide-y-0 sm:rounded-3xl sm:px-2 sm:py-1"
      >
        {steps.map((s) => (
          <li key={s.n} className="flex items-center gap-3 py-3 sm:px-5 sm:py-3.5">
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[#fde4df] text-xs font-black text-primary sm:size-8 sm:text-sm">
              {s.n}
            </span>
            <div className="min-w-0">
              <h4 className="text-xs font-extrabold leading-tight text-foreground sm:text-sm">{s.title}</h4>
              <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground sm:text-xs">{s.text}</p>
            </div>
          </li>
        ))}
      </ol>

      <div className="mt-8 flex flex-wrap items-end justify-between gap-4 sm:mt-14">
        <div>
          <h3 className="text-xl font-black tracking-tight sm:text-3xl">Wybierz swój zestaw</h3>
          <p className="mt-1 text-sm text-muted-foreground sm:text-base">
            {activeTab === 'party'
              ? 'Dwa gotowe zestawy z mini burgerami w siedmiu autorskich smakach, przekąskami i sosami.'
              : 'Catering dla firm: spotkania, integracje i większe zamówienia firmowe (wkrótce dostępne online).'}
          </p>
        </div>
        {(hasParty || hasBusiness) && (
          <div role="tablist" aria-label="Rodzaj zestawu" className="inline-flex rounded-full bg-card p-1 ring-1 ring-border">
            {(
              [
                ...(hasParty ? [['party', 'Party Box', PackageCheck, false] as const] : []),
                ...(hasBusiness ? [['business', 'Business Box', Users, !businessHasActive] as const] : []),
              ]
            ).map(([id, label, Icon, soon]) => (
              <button
                key={id}
                role="tab"
                type="button"
                aria-selected={activeTab === id}
                onClick={() => setTab(id)}
                className={cn(
                  'inline-flex h-9 touch-manipulation items-center gap-2 rounded-full px-4 text-xs font-bold transition-colors sm:h-10 sm:px-5 sm:text-sm',
                  activeTab === id ? 'bg-primary text-primary-foreground shadow-sm' : 'text-foreground/75 hover:text-foreground',
                )}
              >
                <Icon className="size-4" aria-hidden="true" />
                <span>{label}</span>
                {soon && (
                  <span
                    className={cn(
                      'rounded-full px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wide',
                      activeTab === id ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-800',
                    )}
                  >
                    Wkrótce
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>

      <ul key={activeTab} className={cn('mt-4 grid gap-4 sm:mt-6 sm:gap-6', activeTab === 'party' ? 'md:grid-cols-2' : 'md:grid-cols-2 lg:grid-cols-3')}>
        {visible.map((pkg) => (
          <PackageCard key={pkg.slug} pkg={pkg} />
        ))}
      </ul>

      <div id="smaki" className="mt-10 sm:mt-16">
        <p className="font-script text-lg text-primary sm:text-xl">Wyrywek z menu</p>
        <h3 className="mt-1 text-2xl font-black tracking-tight sm:text-4xl">
          7 mini burgerów. <span className="text-primary">7 różnych charakterów.</span>
        </h3>
        <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground sm:text-base">
          Te same autorskie receptury z naszego menu w wersji mini. Dobierasz je w kolejnym kroku rezerwacji albo zostawiasz mix naszej kuchni.
        </p>

        <ul className="mt-4 grid grid-cols-1 overflow-hidden rounded-2xl bg-card ring-1 ring-border/70 sm:mt-6 sm:rounded-3xl lg:grid-cols-2">
          {flavors.map((f, index) => {
            const isLastMobile = index === flavors.length - 1
            const isLastDesktopRow = index >= flavors.length - (flavors.length % 2 === 0 ? 2 : 1)
            return (
              <li
                key={f.id}
                className={cn(
                  'flex items-center gap-3.5 px-3.5 py-3 sm:gap-4 sm:px-5 sm:py-4',
                  !isLastMobile && 'border-b border-border/60',
                  isLastDesktopRow && 'lg:border-b-0',
                  index % 2 === 0 && 'lg:border-r lg:border-border/60',
                )}
              >
                <div className="relative size-14 shrink-0 overflow-hidden rounded-xl bg-cream sm:size-16">
                  <ProductPhoto src={f.image} alt={f.name} sizes="64px" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="truncate text-sm font-black tracking-tight text-foreground sm:text-base">{f.name}</h4>
                    <span className="shrink-0 rounded-full bg-primary/[0.08] px-2 py-0.5 text-[10px] font-bold text-primary sm:px-2.5 sm:text-[11px]">
                      {f.sauces}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs leading-snug text-muted-foreground sm:text-sm">{f.description}</p>
                </div>
              </li>
            )
          })}
        </ul>
      </div>

      <div className="relative mt-8 flex flex-col gap-5 overflow-hidden rounded-3xl bg-gradient-to-br from-[#98130e] via-[#d51c16] to-[#ae130f] p-6 text-white shadow-[0_18px_40px_rgba(134,23,16,0.2)] sm:mt-12 sm:flex-row sm:items-center sm:justify-between sm:rounded-[2rem] sm:p-10">
        <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-20 size-64 rounded-full bg-[#ffad58]/20 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-32 -left-20 size-72 rounded-full bg-[#5a0504]/45 blur-3xl" />
        <div className="relative z-10 max-w-xl">
          <h3 className="text-xl font-black tracking-tight text-balance sm:text-3xl">
            Potrzebujesz czegoś większego albo szytego na miarę?
          </h3>
          <p className="mt-1.5 text-sm leading-relaxed text-white/85 sm:text-base">
            Zadzwoń lub napisz rezerwację - dobierzemy zestaw do liczby gości, diety i budżetu.
          </p>
        </div>
        <div className="relative z-10 flex shrink-0 flex-wrap items-center gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={() => openReservation()}
            className="inline-flex h-11 touch-manipulation items-center gap-2 rounded-full bg-white px-5 text-sm font-bold text-primary shadow-sm transition-transform hover:scale-[1.02] sm:h-12 sm:px-6"
          >
            <span>Zarezerwuj termin</span>
            <ArrowRight className="size-4" aria-hidden="true" />
          </button>
          <a
            href={`tel:${CATERING_PHONE_TEL}`}
            className="inline-flex h-11 items-center gap-2 rounded-full bg-white/15 px-5 text-sm font-semibold text-white ring-1 ring-white/25 transition-colors hover:bg-white/25 sm:h-12"
          >
            <Phone className="size-4" aria-hidden="true" />
            <span>{CATERING_PHONE_DISPLAY}</span>
          </a>
        </div>
      </div>
    </section>
  )
}

function PackageCard({ pkg }: { pkg: CateringPackage }) {
  const isParty = pkg.group === 'party'
  const available = isPackageAvailable(pkg)
  return (
    <li
      className={cn(
        'group relative flex flex-col overflow-hidden rounded-2xl bg-card p-1.5 shadow-sm transition-all duration-300 sm:rounded-3xl sm:p-2',
        available ? 'hover:-translate-y-0.5 hover:shadow-xl hover:shadow-foreground/10' : 'opacity-90',
        pkg.featured && available ? 'ring-2 ring-primary' : 'ring-1 ring-border/70',
      )}
    >
      <div className="relative aspect-[16/9] overflow-hidden rounded-xl bg-cream sm:rounded-2xl">
        <Image
          src={pkg.image}
          alt={pkg.name}
          fill
          sizes="(min-width: 1024px) 33vw, (min-width: 768px) 50vw, 100vw"
          className={cn(
            'object-cover transition-transform duration-500',
            available ? 'group-hover:scale-[1.03]' : 'grayscale-[25%]',
          )}
        />
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-gradient-to-t from-ink/85 via-ink/20 to-transparent" />
        {!available ? (
          <span className="absolute right-3 top-3 rounded-full bg-amber-400 px-2.5 py-1 text-[11px] font-black uppercase tracking-wide text-ink shadow-sm">
            Wkrótce dostępne
          </span>
        ) : (
          pkg.featured && (
            <span className="absolute right-3 top-3 rounded-full bg-primary px-2.5 py-1 text-[11px] font-black uppercase tracking-wide text-primary-foreground shadow-sm">
              Najczęściej wybierany
            </span>
          )
        )}
        <div className="absolute inset-x-4 bottom-3 text-white sm:inset-x-5 sm:bottom-4">
          <p className="text-[11px] font-bold uppercase tracking-widest text-club-gold">{pkg.audience}</p>
          <h4 className="text-xl font-black tracking-tight sm:text-2xl">{pkg.name}</h4>
        </div>
      </div>

      <div className="flex flex-1 flex-col px-2 pb-2 pt-3 sm:px-4 sm:pb-3 sm:pt-4">
        <ul className="grid gap-1.5 text-xs sm:gap-2 sm:text-sm">
          {pkg.items.map((item) => (
            <li key={item} className="flex items-start gap-2">
              <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
        <div className="mt-auto flex items-center justify-between gap-3 border-t border-dashed border-border pt-3 sm:pt-4">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Cena zestawu</p>
            <p className={cn('text-2xl font-black tracking-tight sm:text-3xl', available ? 'text-primary' : 'text-muted-foreground')}>
              {formatPln(pkg.price)}
            </p>
            <p className="mt-0.5 text-[11px] font-medium text-muted-foreground">
              {!available
                ? 'Wkrótce dostępne online'
                : isParty
                  ? 'Dostępny na dziś lub na rezerwację'
                  : 'Rezerwacja z wyprzedzeniem'}
            </p>
          </div>
          {available ? (
            <button
              type="button"
              onClick={() => (isParty ? openBoxChoice({ slug: pkg.slug }) : openReservation({ slug: pkg.slug, occasion: 'firma' }))}
              className="inline-flex h-10 shrink-0 touch-manipulation items-center gap-1.5 rounded-full bg-primary px-4 text-sm font-bold text-primary-foreground shadow-md shadow-primary/30 transition-transform hover:scale-105 active:scale-95 sm:h-11 sm:px-5"
            >
              <span>{isParty ? 'Zamów / Rezerwuj' : 'Rezerwuj'}</span>
              <ArrowRight className="size-4" aria-hidden="true" />
            </button>
          ) : (
            <span className="inline-flex h-10 shrink-0 items-center rounded-full bg-muted px-4 text-xs font-bold text-muted-foreground sm:h-11 sm:px-5 sm:text-sm">
              Wkrótce dostępne
            </span>
          )}
        </div>
      </div>
    </li>
  )
}
