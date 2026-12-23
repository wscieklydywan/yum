# Przełączenie Supabase: Irlandia → Frankfurt

- OLD: `mqnhgvgycadzciwigoug` (eu-west-1, Irlandia), na nim działa produkcja.
- NEW: `gjgalsvzfrywlkkqogjn` (eu-central-1, Frankfurt). Schemat, dane, Storage, polityki Realtime, triggery, cron i ustawienia Auth są już przeniesione.

Wszystkie kroki wykonuje `scripts/db-cutover/cutover.sh`. Skrypt czyta zmienne z `.env.development.local`.

| Polecenie | Co robi |
| --- | --- |
| `status` | Porównuje liczbę wierszy we wszystkich tabelach, użytkowników, pliki i linki do Irlandii |
| `apply-config` | Kopiuje różnice w ustawieniach Auth i polityki `realtime.messages`. Wartość z `NEW_SMTP_PASS` ustawia jako hasło SMTP |
| `freeze` | Przełącza OLD w tryb tylko do odczytu dla API i pauzuje joby pg_cron |
| `sync-db` | Wgrywa świeże dane z OLD do NEW w jednej transakcji i podmienia linki do Storage. Działa tylko przy zamrożonym OLD, a z `--rehearsal` bez zamrożenia |
| `sync-storage` | Dokopiowuje nowe lub zmienione pliki z bucketów |
| `unfreeze` | Odwraca `freeze` (plan awaryjny) |

## Przed dniem przełączenia

1. Dodaj `NEW_SMTP_PASS` (klucz SMTP z Brevo) i uruchom `apply-config`. Hasła SMTP nie da się skopiować, bo API zwraca tylko jego hash.
2. Zrób próbę generalną: `sync-db --rehearsal && sync-storage && status`. Wynik musi brzmieć `RESULT: all counts match`.

## Przerwa techniczna (najlepiej po zamknięciu lokalu)

1. **Włącz przerwę:** w Vercel (Production) ustaw `MAINTENANCE_MODE=1` i zrób redeploy. Strony pokażą komunikat 503, a API zwróci JSON 503.
2. `cutover.sh freeze`
3. `cutover.sh sync-db && cutover.sh sync-storage && cutover.sh status`. Kontynuuj tylko wtedy, gdy `status` pokaże `all counts match`.
4. **Podmień zmienne w Vercel (Production i Preview):**
   - `NEXT_PUBLIC_SUPABASE_URL` ← wartość `NEW_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` ← `NEW_SUPABASE_PUBLISHABLE_KEY`
   - `YUMMY_SUPABASE_SECRET_KEY` ← `NEW_SUPABASE_SECRET_KEY`
   - `SUPABASE_ACCESS_TOKEN` ← `NEW_SUPABASE_ACCESS_TOKEN`
5. Usuń `MAINTENANCE_MODE` i zrób redeploy. Sprawdź logowanie, złożenie zamówienia, panel warsztatu i zdjęcia menu.

Użytkownicy zachowują konta i hasła, ale muszą zalogować się jeszcze raz.

## Plan awaryjny

Przywróć poprzednie zmienne, zrób redeploy i uruchom `cutover.sh unfreeze`. OLD wraca do pracy z danymi sprzed przerwy. Nie usuwaj OLD przez kilka dni.

## Po przełączeniu

Usuń origin Irlandii z `allowedSupabaseOrigins` w `next.config.mjs` oraz zmienne `OLD_DB_URL` i `NEW_*`.
