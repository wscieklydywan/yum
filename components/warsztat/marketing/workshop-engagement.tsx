'use client'

import useSWR from 'swr'
import { BellRing, Loader2, Send } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { EconomicsNote, fetchJson, Metric } from './economics-parts'
import { TabIntro } from './help-parts'
import { ShareReviews } from './share-reviews'
import { GoogleReviews } from './google-reviews'

type Engagement = {
  members: number
  email: { yes: number; no: number; unknown: number }
  push: { members: number; public: number }
  shares: number
  shareLinks: number
  shareVisits: number
  installs: number
}

const pct = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : '–')

export function WorkshopEngagement({ onOpen }: { onOpen?: (id: string) => void }) {
  const { data, error, isLoading } = useSWR<Engagement>('/api/workshop/engagement', fetchJson)

  if (error) return <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700 sm:p-4">{error.message}</p>
  if (isLoading || !data) return <div className="flex justify-center p-10"><Loader2 className="size-6 animate-spin text-primary" aria-label="Wczytywanie" /></div>

  const pushTotal = data.push.members + data.push.public

  return (
    <div className="flex flex-col gap-6">
      <TabIntro
        icon={BellRing}
        title="Zgody i zasięg"
        lead="Ile osób możesz dziś powiadomić: zgody na maile, powiadomienia push, udostępnienia na Facebooku i instalacje aplikacji."
        steps={[
          'Zgodę na maile klient wybiera w okienku przed prośbą o powiadomienia.',
          'Udostępnienia na Facebooku akceptujesz ręcznie na dole strony – obok widać wejścia z linku klienta.',
          'Dane odświeżają się co minutę.',
        ]}
      />

      <section aria-labelledby="eng-email" className="flex flex-col gap-3">
        <h2 id="eng-email" className="text-base font-black text-zinc-900">Maile marketingowe</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Metric label="Zgoda na maile" value={data.email.yes} hint={`${pct(data.email.yes, data.members)} klubu (${data.members})`} tone={data.email.yes > 0 ? 'good' : 'default'} />
          <Metric label="Odmówili" value={data.email.no} hint={pct(data.email.no, data.members)} />
          <Metric label="Jeszcze nie pytani" value={data.email.unknown} hint="zapytamy przy następnej wizycie w aplikacji" tone="warn" />
          <Metric label="Skuteczność pytania" value={pct(data.email.yes, data.email.yes + data.email.no)} hint="zgody / wszystkie odpowiedzi" />
        </div>
      </section>

      <section aria-labelledby="eng-push" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="eng-push" className="text-base font-black text-zinc-900">Powiadomienia i zasięg</h2>
          {onOpen && (
            <Button size="sm" onClick={() => onOpen('club-push')}>
              <Send className="size-3.5" aria-hidden="true" />
              Wyślij powiadomienie push
            </Button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Metric label="Powiadomienia (razem)" value={pushTotal} hint="urządzenia, które dostaną push" tone={pushTotal > 0 ? 'good' : 'default'} />
          <Metric label="W Yummy Club" value={data.push.members} hint="zalogowani klienci" />
          <Metric label="Zaliczone udostępnienia FB" value={data.shares} hint={`${data.shareLinks} os. udostępniło link`} />
          <Metric label="Wejścia z linków FB" value={data.shareVisits} hint="unikalne osoby z poleceń" />
          <Metric label="Instalacje aplikacji" value={data.installs} hint="odebrane zadanie „Dodaj na ekran”" />
        </div>
        <EconomicsNote>
          <p>
            Facebook nie mówi, czy post naprawdę się opublikował. Dlatego każde udostępnienie trafia niżej do sprawdzenia: liczba wejść z osobistego linku klienta pokazuje, czy ktoś ten post zobaczył. Stars (30, ok. 0,70 zł surowca) dopisujemy dopiero po akceptacji, raz na konto.
          </p>
        </EconomicsNote>
      </section>

      <section aria-labelledby="eng-share-review" className="flex flex-col gap-3">
        <h2 id="eng-share-review" className="text-base font-black text-zinc-900">Udostępnienia do sprawdzenia</h2>
        <ShareReviews />
      </section>

      <section aria-labelledby="eng-google-review" className="flex flex-col gap-3">
        <h2 id="eng-google-review" className="text-base font-black text-zinc-900">Opinie Google do sprawdzenia</h2>
        <GoogleReviews />
      </section>
    </div>
  )
}
