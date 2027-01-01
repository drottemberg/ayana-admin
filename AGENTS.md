# Front-end guide

Rules for any React + Vite + TypeScript + Tailwind + TanStack Query application, optionally packaged for iOS and Android with Capacitor.

**Must** sections are not negotiable. Everything else is the default: follow it unless there is a good reason, and say why. Existing code that breaks a rule is not an example to copy. Fix it when you are already changing that part, not in an unrelated change.

Three ideas come first:

1. **Look before you create.** Search `components/ui`, `components/app` and the feature folder for something close. Extend it with a prop or a variant instead of copying it.
2. **No hardcoded styles.** Colours, fonts, radius and shadows come from the theme. Changing the theme must never require touching a component.
3. **The server owns the data.** Every read goes through the query cache, once, under one key.

## Project layout

```text
src/
  index.css            theme tokens, the only place with raw colours and fonts
  config/env.ts        the only file that reads import.meta.env
  components/
    ui/                primitives: Button, TextInput, Badge, Card, Table...
    app/               shared blocks: AppDrawer, StatusPill, DetailCard, page layouts...
    data-table.tsx     the one table for entity lists
  features/<domain>/   everything about one business domain
  pages/               one file per route, assembles features
  routes/              route table and guards
  providers/           auth, settings, modal and drawer registries
  hooks/               hooks shared by several features
  lib/                 API client, query client, entities, cn(), validators
  types/  utils/       shared types, pure functions (dates, money, strings)
```

Dependencies go one way: `pages` → `features` → `components/app` → `components/ui` → `lib`. `components/ui` knows nothing about the business and never calls the API. Import with the `@/` alias.

### A feature folder

| File | Contains | Does not contain |
| --- | --- | --- |
| `api.ts` | One typed function per endpoint, `<verb><Entity>Request` | React, toasts, state |
| `query-keys.ts` | The query keys of the domain | Anything else |
| `use-<entity>.ts` | Query and mutation hooks used in more than one place | JSX |
| `<entity>-columns.tsx` | Table columns | Data loading |
| `<entity>-service.ts` | Available actions, depending on status and permissions | Rendering |
| `components/` | Forms, drawers and cards of the domain | Another domain's logic |

## Theme and styles

### Must

- Raw values (hex, `rgb`, `oklch`, font names) exist only in `src/index.css`.
- Components use semantic classes: `bg-card`, `text-muted-foreground`, `border-border`, `bg-primary`, `text-destructive`, `rounded-lg`, `font-heading`.
- Not allowed in components: `#c67139`, `bg-red-500`, `bg-white`, `text-black`, `bg-[#fff]`, `font-['Figtree']`, `style={{ color: '...' }}`.
- No CSS file per page. If a style is missing, add a token or a component variant.
- A token has one meaning and one name. Do not keep two tokens for the same thing.

### Three levels

```css
/* src/index.css */

/* 1. Palette: raw values, never used in a component */
:root {
  --palette-ink-900: #111825;
  --palette-ink-50: #f6f6f7;
  --palette-green-700: #0a7142;
  --palette-green-50: #eefff6;

  /* 2. Meaning: what the value is for */
  --background: #ffffff;
  --foreground: var(--palette-ink-900);
  --primary: var(--palette-ink-900);
  --primary-foreground: var(--palette-ink-50);
  --success: var(--palette-green-700);
  --success-surface: var(--palette-green-50);
  --radius: 0.5rem;
  --font-body: 'DM Sans Variable', sans-serif;
  --font-title: var(--font-body);
}

/* 3. Tailwind classes: bg-primary, text-success, font-heading... */
@theme inline {
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-primary: var(--primary);
  --color-primary-foreground: var(--primary-foreground);
  --color-success: var(--success);
  --color-success-surface: var(--success-surface);
  --radius-lg: var(--radius);
  --font-sans: var(--font-body);
  --font-heading: var(--font-title);
}
```

A new theme only redefines level 2. It adds no class and changes no component:

```css
[data-theme='warm'] {
  --background: #f5ead8;
  --primary: #c67139;
  --font-title: 'Caprasimo', serif;
}
```

- Dark mode works the same way, with one trigger only (the `.dark` class). Do not mix it with `prefers-color-scheme` rules.
- Every status family has its tokens: `success`, `warning`, `destructive`, `info`, each with a surface colour.
- Bundle the fonts with the app instead of loading them from a CDN: faster, works offline in the native app, and sends no visitor data to a third party.
- Use the Tailwind scale for spacing and text sizes. Repeated text styles become one class or component (`text-h1`, `PageHeader`).
- Arbitrary values (`w-[37px]`) only for a real layout constraint, such as a `calc()` with a safe area. If the same one appears twice, make it a token.
- `style={{ }}` only for values known at runtime (progress width, drag position). For a colour chosen by a customer, set a CSS variable on the container and keep using classes inside.
- Charts use the `--chart-*` tokens. Emails cannot use CSS variables: keep their values in one shared theme file.

## Components

- **Second use: share it.** When a piece of UI is needed a second time, move it to a shared component. Do not copy and adjust.
- **Variants, not copies.** A different look is a `cva` variant of the same component, not `RedButton` or a long `className` at the call site.
- `className` on a shared component is for placement (margin, width, grid), not to restyle it. Always merge with `cn()`.
- Prefer composition (`children`, slots) to a growing list of booleans.
- One component, one job. Above roughly 300 lines, split it: data in a hook, sections in components.
- Pages stay thin: load, check permissions, assemble.
- Use the shared blocks: `PageHeader`, `DataTableAsync`, `AppDrawer`, `EmptyBlock`, `FormError`, `Spinner`, `StatusPill`. Never write a local version of `formatDate`, `formatMoney` or a status badge.
- One icon library, one toast system, one date library.

```tsx
import { cva, type VariantProps } from 'class-variance-authority'

import { cn } from '@/lib/utils'

const toneVariants = cva('inline-flex h-6 items-center rounded-md px-2 text-xs font-semibold', {
  variants: {
    tone: {
      neutral: 'bg-muted text-muted-foreground',
      success: 'bg-success-surface text-success',
      danger: 'bg-destructive/10 text-destructive',
    },
  },
  defaultVariants: { tone: 'neutral' },
})

type ToneBadgeProps = React.ComponentProps<'span'> & VariantProps<typeof toneVariants>

export function ToneBadge({ tone, className, ...props }: ToneBadgeProps) {
  return <span className={cn(toneVariants({ tone }), className)} {...props} />
}
```

The mapping from a business status to a tone lives once, in the feature: `const statusTone = { ACTIVE: 'success', CANCELLED: 'danger' } as const`.

## API access

### Must

- All calls go through the single `apiClient`. It sets the base URL, token, organization, language and timezone, refreshes the session and converts errors to `ApiError`. No `fetch` or `axios` in a component.
- Every read uses TanStack Query. **Never load data with `useEffect` + `useState`**: no cache, no deduplication, duplicate calls.
- Query keys come from `query-keys.ts`. No inline `['customers', id]`: two spellings mean two requests and a missed refresh.
- The key contains everything that changes the result: id, filters, page, organization.
- Never call the API in a loop or once per table row. Ask for a list endpoint that returns the needed fields, or a batch endpoint.

```ts
// features/customers/query-keys.ts
export const customersQueryKeys = {
  all: ['customers'] as const,
  lists: () => [...customersQueryKeys.all, 'list'] as const,
  detail: (customerId: string) => [...customersQueryKeys.all, 'detail', customerId] as const,
}
```

```ts
// features/customers/use-customer.ts
import { useMutation, useQueryClient } from '@tanstack/react-query'

import { getCustomerRequest, updateCustomerRequest } from '@/features/customers/api'
import { customersQueryKeys } from '@/features/customers/query-keys'
import { useDetailQuery } from '@/lib/query-hooks'
import type { CreateCustomerPayload } from '@/types/customer'

export function useCustomer(customerId: string) {
  return useDetailQuery({
    queryKey: customersQueryKeys.detail(customerId),
    queryFn: () => getCustomerRequest(customerId),
    enabled: Boolean(customerId),
  })
}

export function useUpdateCustomer(customerId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (payload: CreateCustomerPayload) => updateCustomerRequest(customerId, payload),
    onSuccess: async (customer) => {
      queryClient.setQueryData(customersQueryKeys.detail(customerId), customer)
      await queryClient.invalidateQueries({ queryKey: customersQueryKeys.lists() })
    },
  })
}
```

### Fetch once

- **Share by key, not by props.** Several components can call `useCustomer(id)`: with the same key, there is one request.
- **Choose the freshness by type of data**, with the shared hooks `useListQuery`, `useDetailQuery`, `useDictionaryQuery`. Durations live in `query-config.ts`, not in components. Data that rarely changes (countries, categories) gets a long one.
- `refetchOnMount: 'always'` cancels the cache. Use it only where stale data would cause a mistake. After a change, invalidate instead.
- **Load only what is visible.** Use `enabled` for a closed drawer, an inactive tab or a missing id.
- **Avoid waterfalls.** Independent queries start together. A detail page that needs many blocks uses one batch request, which then fills the cache of each block.
- **Search is debounced** (300 ms). Keep the previous rows on screen with `placeholderData`.
- **Lists are paginated, filtered and sorted by the server.** Do not load 400 rows to filter in the browser. Select inputs search on the server, page by page.
- **Refresh precisely.** Invalidate the keys that changed. `invalidateQueries()` without a key reloads everything: only when switching organization or account.
- **Live data:** prefer a socket event that invalidates one key. Poll only as a fallback, at 30 seconds or more, slower or off while the socket is connected. No `setInterval` around a request.
- **Clean up.** Every socket listener, timer and subscription is removed in the effect's cleanup function.
- **Errors:** retry reads once. Never retry a 4xx or automatically repeat a create or payment. Disable the submit button while the mutation is pending.
- Do not copy query data into `useState`. Derive it, with `select` or `useMemo` when costly.
- Every screen handles four states: loading, error with a way to retry, empty, data.

## Lists, forms and overlays

- **Entity lists** use `DataTableAsync`: search, filters, sorting and pagination stay in the URL, so a view can be shared and survives a reload.
- **Forms** use react-hook-form with a zod schema; the type comes from `z.infer`. Shared rules (password, phone) live in `lib`. Create and edit use the same form.
- The backend validates again. Show its error with `FormError` and keep what the user typed.
- **Create and edit** open in an `AppDrawer`. Dialogs are for confirmations and short questions.
- Overlays are registered once with an id and typed props, then opened with `Drawer.show(DrawerId.X, props)` or `Modals.confirm(...)`. Closing a form with unsaved changes asks for confirmation.

State goes to the smallest place that works: server data in the query cache, filters and tabs in the URL, the rest in `useState`. Context is only for truly global values (session, settings).

## Features and permissions

The session endpoint returns `features` (what the user sees) and `permissions` (what the user may do).

- Routes and menu entries check `session.hasFeature(...)`; buttons and row actions check `session.permissions.<entity>`.
- When information is missing, hide. Never deduce a right from a role name in a component.
- This only improves the display. The backend must refuse the action by itself.

## TypeScript and code

- No `any`. Use `unknown` and narrow it. API types are declared once.
- Constants instead of repeated strings: `Feature.ORDERS`, `OrderStatus.PAID`.
- Entities may wrap API data to add getters; the serializer is named `toJson()`.
- Pages are loaded with `lazy()`. Import icons one by one. Load heavy libraries (editor, spreadsheet, charts) only where needed.
- Text shown to users goes through i18n, never inline. Dates, amounts and numbers go through the shared formatters.
- `useEffect` only synchronises with something outside React. Most of the time, a derived value or an event handler is enough.
- Lists use a stable id as `key`, not the index.
- Comments explain why, not what. Delete dead code and template leftovers.

## Accessibility and mobile

- Real `button`, `a` and `label` elements. Icon-only buttons have an `aria-label`. Focus stays visible.
- Colour is never the only signal: a status also has a text.
- Check every screen at phone width and on desktop, with the keyboard open for forms.

## Security (must)

- Everything in the bundle is public, including every `VITE_*` value. No secret, private key or internal credential.
- `src/config/env.ts` reads and validates the environment. A missing required value stops the build or startup; no silent fallback to `localhost`.
- Session tokens: `HttpOnly`, `Secure` cookies on the web when the backend supports them; Keychain or Keystore storage in the native app. Only the API client touches them.
- Logging out clears the tokens, the query cache and stored user data. Switching organization clears the data of the previous one.
- No token or personal data in URLs, logs, analytics or error reports. Do not keep personal data in `localStorage`.
- No `dangerouslySetInnerHTML` with unsanitised content. Check the protocol of links coming from users.
- Sensitive actions ask for confirmation and are recorded by the backend.
- Before adding a package: is it needed, maintained, and free of known vulnerabilities? Commit the lockfile and install with `npm ci`.

## Native app: Capacitor and OTA updates

The native app contains the same web build as the website (`dist/`). There is one code base.

- **Capacitor** wraps the web build in the `ios/` and `android/` projects and gives access to native features.
- **Capgo** (`@capgo/capacitor-updater`) replaces the web part of an installed app without a store release. We host the update server ourselves; there is no Capgo cloud.

### Store release or OTA?

| Change | How it ships |
| --- | --- |
| React code, styles, texts, images, `VITE_*` values | OTA |
| New or upgraded native plugin | Store release |
| Permissions, icons, signing, app links, bundle id | Store release |
| `capacitor.config.ts`, including the update URL | Store release |

### Files

| File | Role |
| --- | --- |
| `capacitor.config.ts` | App id, `webDir`, updater settings |
| `.env.capacitor` | Local device testing, not committed |
| `.env.capacitor.production` | Store builds, not committed |
| `scripts/capacitor-sync.mjs` | Checks the environment, builds, then runs `cap sync` |
| `scripts/ota-publish.mjs` | Local publish: build, zip, checksum, `latest.json` |
| `scripts/ota-publish-version.mjs` | The same step in production, run by the deployment |
| `scripts/ota-server.mjs` | Serves `/updates`, `/bundles/*`, `/stats`, `/health` |
| `OTA_VERSION` | Minimum version of the next production bundle |
| `.ota/` | Published bundles and `latest.json`, not committed |
| `src/components/CapgoReady.tsx` | Confirms startup and shows the update banner |

### How an update reaches a phone

1. A push to the production branch builds the app, deploys the website and uploads the same build as a zip.
2. The server publishes it as `X.Y.Z` with its SHA-256 checksum. If `OTA_VERSION` is not above the published version, the last number is incremented automatically. **So every production push also updates the mobile apps.**
3. The app sends its version to `/updates`. If a higher one exists, it receives the URL and checksum and downloads the bundle.
4. The bundle is applied when the app goes to the background, or at once if the user taps the update button.
5. The new bundle calls `notifyAppReady()`. Without that call, Capgo considers the update broken and returns to the previous bundle.

### Commands

```sh
npm run cap:ios                  # build, sync and open Xcode
npm run cap:android              # build, sync and open Android Studio
npm run cap:sync                 # build and sync both platforms
npm run cap:sync:production      # same, with the production settings, before a store build
npm run ota:serve                # local update server
npm run ota:publish -- 1.0.1     # publish a local bundle, always a higher version
```

To test on a phone, use the computer's LAN address, not `localhost`, in the API and OTA URLs.

### Must

- `notifyAppReady()` stays at the root of the app, outside authentication, data loading and anything that may fail.
- An OTA bundle runs in **older installed binaries**. Before using a new plugin, check `Capacitor.isPluginAvailable('Name')` and provide a fallback. The server does not filter by native version.
- Ship the store release containing a plugin before the OTA that depends on it.
- Make store builds from the code in production, so that an older OTA bundle does not replace newer code.
- Versions only go up. A published bundle is never modified. To roll back, publish the old code under a higher version.
- Update URLs use HTTPS outside local testing. The checksum detects a damaged file, not a compromised server: restrict access to the server and to the deployment key.
- Increase the Android `versionCode` and the iOS build number for every store upload. They are separate from the OTA version.
- Signing keys, passwords and store credentials never enter the repository.
- OTA is for fixes and improvements. A change to the purpose of the app goes through store review.
- The backend stays compatible with older app versions: some phones update late.

### Native code in components

- Check `Capacitor.isNativePlatform()` before calling a plugin, and always provide web behaviour. Keep this inside a hook or a dedicated component, not spread over pages.
- Remove plugin listeners on cleanup, including when the component unmounts before the listener is ready.
- Ask for a permission when the user needs the feature, not at startup, and handle a refusal.
- Respect safe areas with `env(safe-area-inset-*)`, handled once in the layout.

## Before you finish

1. `npm run lint` and `npm run build` pass.
2. No new hardcoded style. This must show nothing for the lines you added:

   ```sh
   git diff -U0 -- '*.tsx' '*.ts' | grep -E '^\+' | grep -E '#[0-9a-fA-F]{3,8}\b|(bg|text|border|ring|fill|stroke)-(white|black|(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-[0-9]+)'
   ```

3. In the browser's network tab, opening the screen sends each request once, and typing in a search field does not send one per letter.
4. Loading, error, empty and mobile states were checked on screen.
5. No component, formatter or query key was duplicated.
6. If the change touches the native app: does it need a store release, and does it still work in the previous binary?
7. Say what was not tested.
