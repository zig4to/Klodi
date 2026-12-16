# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Kaj je Klodi

**Klodi** = Claude Code v oblaku nad GitHub repozitoriji uporabnikov Bitneverse — deluje
brez prižganega računalnika. Videz in funkcije so iz **Live Claude**
(`zaganjalnik/claude.html` + `claude.js`): predogled + pogovor, ročaj,
Načrt / Izvedi načrt, Samodejno, Dovoli/Zavrni, Push, Ustavi. Razlika:
Claude teče v **GitHub Actions v repozitoriju uporabnika** (njegove minute,
njegova naročnina ali API ključ), dogodki pridejo prek Supabase Realtime,
spremembe gredo po koncu teka direktno v privzeto vejo ali v PR (nastavitev
repozitorija). Gumb **Push** (na mestu nekdanjega Nov pogovor) deluje samo v živi seji:
konča sejo in objavi (`/api/live` op `end`), nato jo sam znova prižge; gumb Živo sejo zažene, med
zagonom prekliče, med tekom pa po potrditvi (kartica „Konec žive seje“ v klepetu) konča in objavi
**brez** ponovnega prižiga (enak op `end`, le brez oznake `-relive`). Med delom Clauda sta oba onemogočena.
Po Push (seja `ended`, največ 15 min po kliku, oznaka `cc-<repo>-relive` v localStorage) `CloudChat`
živo sejo sam znova prižge v istem pogovoru. Kartica na nadzorni plošči odpre `/r/<id>?zivo=1` → `CloudChat` živo sejo zažene sam (če ne teče
in Claude ne dela), parameter nato odstrani.
`/api/new` ostaja, gumba zanj ni.

Ogrodje je kopija **Kviza** (prijava, SSO iz huba Bitneverse, tema, PWA).
Isti Supabase projekt **ProjektiBaze** (`abjnxhfxjolwwxlckkje`), tabele
`cloud_*`. Stack: Next.js 16 · React 19 · TypeScript · Tailwind v4 ·
`@supabase/ssr`. Barva `#0ea5e9` → `#6366f1`, znak: bel oblak (Lucide cloud,
polno) — `src/app/icon.svg`, `public/icon.svg`, `components/Logo.tsx`.
Jezik: slovenščina. Dev port **3010**.

## Ukazi

```bash
npm install
npm run dev      # http://localhost:3010
npm run lint
npm run build
```

Ni testov. Runner lokalno: lažen API + pravi Claude
(`CLAUDE_BIN=<pot do claude.exe> CC_API=… CC_RUN=… CC_TOKEN=… node public/runner/bridge.mjs claude`).

## Pogoji Anthropic (pomembno)

Aplikacija **nikoli ne sprejme, shrani ali posreduje** Claude tokenov
uporabnikov (code.claude.com/docs/en/legal-and-compliance: tretje aplikacije
ne smejo zbirati/posredovati Claude.ai poverilnic). Uporabnik sam doda secret
`CLAUDE_CODE_OAUTH_TOKEN` (`claude setup-token`) ali `ANTHROPIC_API_KEY` v
svoj repozitorij; aplikacija prek GitHub App (Secrets: read) preveri le, da
**ime** secreta obstaja (`cloud_repos.secret_name`). Ne dodajaj polja za
vpis tokena.

## Tok

1. **Poveži GitHub** (`/api/github/install` → GitHub App namestitev, state v
   piškotku) → setup URL `/api/github/callback` z `installation_id` + `code`
   (App ima vklopljeno *Request user authorization during installation*):
   `userCanAccessInstallation` z uporabniškim OAuth žetonom preveri, da
   namestitev res pripada temu GitHub uporabniku → `cloud_installations`.
2. **Omogoči repo** (`POST /api/repos`): vrstica `cloud_repos` (barve/ikona iz
   `src/lib/suite-apps.json` = zaganjalnik/apps.json po GitHub imenu), App
   zapiše `.github/workflows/klodi.yml` (`src/lib/workflow.ts`) v
   privzeto vejo, preveri secret.
3. **Prompt** (`/api/run`, `/api/execute`, `/api/allow`): `startRun` naredi
   `cloud_runs` (enkraten žeton, v bazi samo sha256) in `workflow_dispatch`
   (vhodi samo `run_id`, `thread_id`, `token`, `api`).
4. **Runner** (`public/runner/bridge.mjs`, prenese ga workflow z `$api/runner/bridge.mjs`):
   `claude` korak → `/api/runner/start` (prompt, argumenti iz `src/lib/rules.ts`,
   `--resume` iz `cloud_threads.session_id`) → `claude -p stream-json` →
   elementi `{k:…}` (ista oblika kot `claude.js`) v paketih na
   `/api/runner/events` (na koncu še `result`). **Workflow v3**: job `claude`
   (samo `contents: read`) na koncu `bridge.mjs pack` → binarni patch glede na
   `CC_BASE` (= `github.sha`) kot artifact `klodi-patch`; job `objavi`
   (svež stroj, edini z `GH_TOKEN`) runner prenese na novo, `bridge.mjs publish`:
   način/vejo/sporočilo z API-ja (`/api/runner/info`, v seji op `info`) →
   `git apply` → commit → rebase na najnovejšo vejo → push v main ali veja
   `klodi/<run>` + PR (ob sporu v načinu main samodejno PR) → `/api/runner/finish`.
   Ukaz `finish` ostaja za stare v2 workflowe. Pred vsakim dispatchem
   `installWorkflow` workflow posodobi (brez spremembe ni commita).
5. Seja med teki: `actions/cache` za `~/.claude/projects`, ključ thread.
6. **Ustavi** (`/api/stop`): cancel teka na GitHubu + status `cancelled`;
   runner ob 410 ubije Clauda. Webhook `workflow_run` je rezerva za status.
7. **Živa seja** (gumb Živo, `/api/live` op `start`/`end`, workflow z vhodom
   `live`, timeout 360 min): `cloud_sessions` (žeton seje; teki v seji imajo
   isti `token_hash` + `cloud_runs.session_id`). Runner `CC_LIVE=1`: `npm ci` +
   `npm run dev` (port iz izpisa; brez skripte `dev` statični strežnik :8080) →
   proxy :8787 (piškotki → `SameSite=None; Secure; Partitioned` v Set-Cookie in prek vstavljene
   skripte za `document.cookie`, ker se Lax piškotki iz iframa ne pošiljajo → ob vsakem kliku
   bi bila spet prijava; Host `localhost:<port>`, Location brez localhost, WebSocket) →
   `cloudflared` quick tunnel (če se proces ustavi, do 3 poskusi s 5/10 s premora; napaka
   predogleda vsebuje zadnje vrstice izpisa, prednostno tiste z ERR/error) →
   `/api/runner/session` op `preview` → zanka op `next` (vsake 3 s) → za vsak
   prompt nov `claude -p --resume` + `--append-system-prompt` o dev strežniku.
   Prompti v seji ne naredijo dispatcha (`startRun` jih samo postavi v vrsto).
   Konec: Push (status `ending`), 20 min brez dela ali 340 min → job
   „objavi“ commita vse naenkrat → op `finish`. Ustavi v seji ustavi le
   trenutni prompt. Aplikacijam iz zbirke `CloudChat` poda prijavo kot hub (`#sb_at=…&sb_rt=…` v src okvirja) —
   vsakič **novo sejo** iz `/api/sso` (admin `generateLink` magiclink + `verifyOtp` na strežniku), nikoli
   Klodijeve: deljen refresh token se ob rotaciji v okvirju prekliče (`session_not_found`). Runner poda javna
   `NEXT_PUBLIC_SUPABASE_URL/ANON_KEY`. Next aplikacije rabijo
   `**.trycloudflare.com` v `allowedDevOrigins`, sicer HMR/JS ne deluje.
8. **Migracije baze** (workflow v4, vedno samo po kliku): Claude migracijo samo napiše
   (`supabase/migrations/*.sql`, navodilo `systemPrompt` v `rules.ts` prek
   `--append-system-prompt`). Job „objavi“ (`changedMigrations`) javi nove/spremenjene datoteke
   ob finish → `cloud_migrations` (pending) → kartica „Migracija baze“ v `CloudChat` s SQL.
   Izvedi migracijo (`/api/migrate` op `run`; v načinu PR šele, ko je PR združen; starejše
   odprte najprej) → dispatch z vhodom `migrate=1` → job `migriraj` (svež stroj, brez Clauda,
   edini s secretom `SUPABASE_DB_URL`): `bridge.mjs migrate` vzame potrjen SQL z
   `/api/runner/migration`, preveri, da je enak datoteki v privzeti veji, in ga pošlje kot en niz
   `psql -c` (ena transakcija + zapis v `supabase_migrations.schema_migrations`; psql ga ne
   razčlenjuje, zato `\!` ne deluje; max 120 KB). Claude dobi kvečjemu `SUPABASE_DB_URL_RO`
   (vloga `klodi_ro`, samo branje: shema + podatki v `public`, glej Baza), `Bash(psql *)` je v ALLOWED.
   Bridge niz razstavi v `PG*` spremenljivke, Claude kliče gol `psql -c …`: ukaza z `$SPREMENLJIVKA`
   Claude Code nikoli ne odobri samodejno (okno Dovoli kljub pravilu).
   V živi seji se migracija objavi šele s Push: runner po vsakem promptu pogleda
   `git status supabase/migrations` in v pogovor doda opomnik „Migracija čaka na objavo“.
   Imena secretov v `cloud_repos.db_secrets` (`checkSecret`). Pooler niz (Session), ker
   Actions nima IPv6.

## Varnost

- `GH_TOKEN` (contents/PR write) ima samo job „objavi“ na **svežem stroju**, ki
  iz joba `claude` vzame le patch (podatki): Claude lahko na svojem stroju
  spremeni runner, git hooke/config ali programe na PATH, a to ne doseže koraka z
  žetonom (v v2 je bila objava na istem stroju — luknja). Job `claude` ima samo
  `contents: read`. `git push` je v
  `DANGER` (rules.ts) in `NEVER`, gumb Dovoli ga ne more dovoliti.
- Bridge iz okolja Clauda odstrani `CC_TOKEN`, `GH_TOKEN`, `GITHUB_TOKEN`,
  `ACTIONS_*` žetone.
- Vse `/api/*` (razen runner/webhook) gredo skozi `requireUser()`:
  prijava + `has_app_access('klodi')` (admini huba vedno). Vsako
  dejanje preveri lastnika (`ownRepo`). Service role samo v `src/lib/supabase/admin.ts`.
- RLS: samo `select` lastnih vrstic + `has_app_access`; pisanje samo strežnik.
  `cloud_runs.token_hash` ni berljiv (stolpčni grant).
- `/api/*` in `/runner/*` sta v `middleware.ts` javna (route same vrnejo 401),
  SW jih ne predpomni. Vercel **Deployment Protection mora prepuščati**
  `/runner/bridge.mjs`, `/api/runner/*`, `/api/github/*` (najlažje: izklopi).

## Okolje, deploy

`.env.example`: Supabase (URL, anon, **service role**), `APP_URL`,
`GITHUB_APP_ID`, `GITHUB_APP_SLUG`, `GITHUB_APP_CLIENT_ID`,
`GITHUB_APP_CLIENT_SECRET`, `GITHUB_WEBHOOK_SECRET`, `GITHUB_APP_PRIVATE_KEY`.

Produkcija: **https://klodi-ruby.vercel.app** (Vercel projekt `klodi`,
`APP_URL` brez `/` na koncu). Vseh 10 spremenljivk je v Vercelu (Production);
Sensitive so `SUPABASE_SERVICE_ROLE_KEY`, `GITHUB_APP_CLIENT_SECRET`,
`GITHUB_WEBHOOK_SECRET`, `GITHUB_APP_PRIVATE_KEY`. Vercel Authentication je
izklopljen. Nove spremenljivke veljajo šele po Redeploy.

GitHub App **„Klodi App“** (ime „Klodi“ je zasedeno), slug **`klodi-app`**,
App ID `5735688`, račun zig4to, *Any account*
(`github.com/settings/apps/klodi-app`):
- Callback (Redirect) URI: `$APP_URL/api/github/callback`, ☑ *Request user
  authorization (OAuth) during installation* (zato je Setup URL siv/prazen),
  ☑ *Redirect on update*.
- Webhook URL: `$APP_URL/api/github/webhook` + secret. Dogodki: *Workflow run*
  (installation dogodki pridejo sami).
- Dovoljenja repozitorija: Actions RW, Contents RW, Workflows RW, Secrets R,
  Pull requests RW, Metadata R.
- Client secret je na zavihku **Credentials** (ne General). Private key in
  client secret GitHub pokaže samo enkrat.

Secret `CLAUDE_CODE_OAUTH_TOKEN` (`claude setup-token`) mora biti v **vsakem**
repozitoriju posebej — osebni račun nima skupnih Actions secretov. Status v
Nastavitvah se osveži šele ob kliku **Preveri** (`checkSecret`). Uporabnik ga
doda sam (spletno ali `gh secret set … --body`), nikoli prek Klodija/pogovora.

`cloud_repos.deploy_url` (polje „Predogled“) kaže **objavljeno** aplikacijo:
sprememba je vidna šele po deployu (Vercel/Pages), ne v živo. Za zig4to
repozitorije je naslov iz Bitneverse (`apps-registry.js` v repozitoriju `TomsStudios`).

Plošča Bitneverse (`apps-registry.js` v repozitoriju `TomsStudios`): kartica `id: "klodi"`,
vidna uporabnikom z `app_access` `klodi` (dodeli v `admin.html`).

Živa seja (tok 7) kaže dev strežnik prek tunela namesto `deploy_url`; stane
minute Actions (zasebni repo), zagon 1–2 min, max ~6 h.

**Pred `git push` vedno vprašaj Žigo.**

## Baza (Supabase)

| Migracija | Vsebina | Stanje |
|---|---|---|
| `0001_init` | `cloud_installations`, `cloud_repos`, `cloud_threads`, `cloud_runs`, `cloud_events`, RLS, Realtime | izvedena 2026-11-12 (`cloud_init` + `cloud_runs_hide_token` + `cloud_access_klodi`) |
| `0002_live` | `cloud_sessions` (živa seja), `cloud_runs.session_id`, RLS, stolpčni grant brez `token_hash`, Realtime | izvedena 2026-11-13 (`cloud_live_sessions`) |
| `0003_migrations` | `cloud_migrations`, `cloud_repos.db_secrets`, RLS, stolpčni grant brez `token_hash`, Realtime | izvedena 2026-11-19 (`cloud_migrations`) |
| `0004_klodi_ro_read` | `klodi_ro`: select na `public` (+ default privileges za nove tabele postgres), `bypassrls`; brez `cloud_*` in stolpcev `token` | izvedena 2026-12-16 (`klodi_ro_read`) |

Vloga `klodi_ro` (za `SUPABASE_DB_URL_RO`) je ustvarjena 2026-11-19 (`klodi_ro_role`): login, brez
članstev, `default_transaction_read_only`, `statement_timeout 15s`, največ 5 povezav. Od 0004 bere
podatke v `public` (Claude v Actions jih vidi): nova tabela z žetoni/skrivnostmi → `revoke select … from klodi_ro`.
Geslo nastavi Žiga sam (`alter role klodi_ro password …` v SQL Editorju), nikoli prek pogovora.

`src/lib/types/database.types.ts` je ročno napisan — ob novi migraciji ga posodobi.

## Pasti

- `chat.css` je CSS iz `claude.html`, ugnezden pod `.cc` (CSS nesting);
  `@keyframes` mora biti zunaj gnezdenja. Tema prek `[data-theme="dark"] &`.
- Ne kliči `setState` v `useEffect` (lint) — prvo nalaganje je v `setTimeout(…, 0)`.
- `public/sw.js` je network-first; ob spremembi povečaj `VERZIJA`.
- Realtime za `cloud_runs` morda ne dostavi sprememb zaradi stolpčnega granta;
  zato `CloudChat` med tekom preveri stanje vsakih 8 s.
- Datoteke so CRLF na Windows; za popravke raje Edit kot sed z regexi.
