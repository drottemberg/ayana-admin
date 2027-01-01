# Audit du front : factorisation, styles, appels API

Audit du 28/12/2026, sur la copie de travail (commit `63fe2db` + 12 fichiers modifiés non commités). Règles de référence : [`AGENTS.md`](AGENTS.md).

## Verdict

| Sujet | État | Résumé |
| --- | --- | --- |
| Structure et composants de base | Bon | Primitives `components/ui`, `DataTableAsync`, drawers et client API communs, bien utilisés |
| Code copié-collé | Correct | 2,15 % des lignes TSX ; quelques copies importantes à supprimer |
| Styles | Mauvais | Thème non centralisé : changer une couleur ou une police oblige à modifier des dizaines de fichiers |
| Appels API | Moyen | Client et cache corrects, mais clés en dur, cache contourné et chargements hors cache |
| Build | **Cassé** | `tsc` échoue sur la copie de travail |

## Consignes pour Codex

1. Lire `AGENTS.md` avant de commencer.
2. Une tâche = une petite modification séparée, dans l'ordre de la section « Plan ».
3. Ne pas écraser les 12 fichiers déjà modifiés : ils contiennent le travail de quelqu'un d'autre. Relire `git diff` avant d'y toucher.
4. Une factorisation ne change ni le comportement, ni l'apparence. Si un changement visible est nécessaire, le signaler.
5. Les numéros de ligne datent de cet audit. Retrouver le code par son nom s'ils ont bougé.
6. Avant suppression d'un fichier, rechercher à nouveau ses imports.
7. Après chaque tâche : `npx tsc -b`, `npx eslint <fichiers modifiés>`, puis vérifier l'écran. Le projet n'a pas de tests automatiques.
8. Ne pas commiter ni pousser sans demande. Un push sur `production` publie aussi une mise à jour des apps mobiles.

---

## P0 : à corriger tout de suite

### P0.1 Le build ne passe plus

`src/lib/api/organizations.ts`, modification non commitée : l'import de `SortOrder` a été supprimé, mais il est encore utilisé lignes 46 et 68. `OrganizationDto` est importé sans être utilisé.

```text
organizations.ts(3,1): error TS6133: 'OrganizationDto' is declared but its value is never read.
organizations.ts(46,12): error TS2304: Cannot find name 'SortOrder'.
organizations.ts(68,12): error TS2304: Cannot find name 'SortOrder'.
```

Le déploiement lance `npm run build`, donc `tsc` : il échouera si cette modification est poussée telle quelle.

**À faire :** remettre `SortOrder` dans l'import de `@/lib/api-types`, retirer l'import `OrganizationDto`. Garder la suppression des anciennes fonctions `/organizations/*`.

### P0.2 Hooks appelés sous condition

- `src/components/forms/auth/CreatePasswordForm.tsx:54` et `:63` : `useForm` et `useMemo` sont après un `return`. Si la condition change entre deux rendus, React plante.
- `src/components/ui/phone-input.tsx:102` : `id ?? React.useId()`.

**À faire :** pour le formulaire, sortir la partie valide dans un composant enfant. Pour le téléphone : `const generatedId = React.useId()`, puis `const inputId = id ?? generatedId`.

### P0.3 Changement d'organisation : anciennes données encore affichées

`src/components/org-switcher.tsx:95-129` appelle `invalidateQueries()` sans vider le cache. Les anciennes données restent donc visibles jusqu'à la réponse du serveur, et le restent si la requête échoue. `handleSelectOrganization` invalide aussi `connect` deux fois.

Le lieu sélectionné part dans l'en-tête `x-org-id`, mais il manque dans certaines clés, par exemple le compteur de réservations de `AppSidebar.tsx:300`.

**À faire :**
- organisation : annuler les requêtes en cours, retirer du cache les données de l'ancienne organisation, puis recharger `connect` une seule fois ;
- lieu : ajouter l'organisation et le lieu aux clés des données qui en dépendent.

**Vérifier :** avec un réseau ralenti, passer de A à B ne montre jamais une donnée de A.

---

## P1 : appels API

### Ce qui est bien, à garder

- `lib/api-client.ts` : un client unique, avec un seul rafraîchissement du token même si plusieurs requêtes échouent ensemble.
- `DataTableAsync` : pagination serveur, lignes précédentes conservées, état dans l'URL.
- `SelectInputAsync` : recherche avec un délai de 300 ms.
- Déconnexion : tokens et cache sont vidés.
- `CustomerPage` : les tables remplies par le batch ne sont pas rechargées une deuxième fois.

### P1.1 Clés de cache écrites en dur

96 occurrences de `queryKey: ['...']`. Les plus fréquentes : `coaches` (19), `orders` (11), `customer-broadcast` (11), `rooms` (6). `coachesQueryKeys` et `ordersQueryKeys` existent mais ne sont pas toujours utilisées ; `features/rooms` n'a pas de fichier `query-keys.ts`.

Conséquence concrète : les coachs d'un lieu sont chargés sous plusieurs clés, donc plusieurs fois :

- `ClassSessionCreateDrawer.tsx:80` : `[..., locationId, 'create-session']`
- `CreateLocationForm.tsx:129` : `[..., location?.id, 'location-default']`
- `LocationPage.tsx:213` : `[..., locationId, 'location-default-details']`

**À faire :** créer les `query-keys.ts` manquants, remplacer les clés en dur, puis créer `useLocationCoaches(locationId, classTypeId?)` et `useLocationRooms(locationId)`. Ne fusionner deux clés que si l'appel et ses paramètres sont identiques.

### P1.2 Cache contourné

`refetchOnMount: 'always'` : une cinquantaine d'occurrences dans 32 fichiers. Chaque retour sur un écran recharge tout, même si les données ont 2 secondes.

**À faire :** le retirer des listes et modules dont les mutations invalident déjà la bonne clé. Le garder, avec un commentaire, là où une donnée ancienne est dangereuse (QR d'accès, crédits, paiement). Procéder domaine par domaine et contrôler qu'une création ou une modification rafraîchit toujours la liste.

### P1.3 Données chargées avec `useEffect` + `useState`

Pas de cache ni de partage : chaque ouverture refait les appels.

| Fichier | Appels |
| --- | --- |
| `pages/app/PartnershipsPage.tsx:179` | 3 listes, dont 2 de 500 lignes |
| `features/customers/CustomerSettingsEditDrawer.tsx:137` | configuration, profil, liens |
| `features/integrations/ClassPassSetupDrawer.tsx:78` | installation, lieux, puis appels par lieu |
| `features/integrations/Egym2SetupDrawer.tsx:49`, `EgymSetupDrawer.tsx:28` | installation, lieux |
| `features/integrations/PartnerSettlementManager.tsx:57` | revenus, règlements |
| `features/organizations/OrganizationBrandingFields.tsx:19`, `pages/app/SettingsPage.tsx:114` | même aperçu de marque |
| `features/customers/components/CreateCustomerForm.tsx:174`, `features/locations/components/CreateLocationForm.tsx:242` | liens des apps |
| `features/devices/AccessDeviceDrawer.tsx:76` | lieux |
| `features/booking-portal/BookingPortalPage.tsx:452, 756, 779, 804, 1000` | portail public |
| `features/storefront/StorefrontPage.tsx:293, 321, 371` | boutique publique |

**À faire :** passer les **lectures** à `useQuery` avec `enabled: open`. Ne pas convertir à l'aveugle les effets qui modifient quelque chose (vérification d'un paiement, commande envoyée à un appareil).

Les deux portails publics sont rendus sans `QueryClientProvider` (`src/main.tsx`) : l'ajouter d'abord.

### P1.4 Une requête par élément

- Actions en masse : `issue-service.ts:54`, `organization-service.ts:82` et `:97`, `user-service.ts:99`, `location-service.ts:29`, `contracts/api.ts:436`, `media-campaign-service.ts:97, 167, 192`, `device-group-service.ts:68`, `store-group-service.ts:62`.
- Lectures : `ClassPassSetupDrawer.tsx:100` et `:142`, deux requêtes par lieu.

Avec `Promise.all`, un seul échec affiche une erreur alors que les autres actions ont réussi, et l'invalidation placée après n'est pas exécutée.

**À faire :** demander des routes groupées au backend (`{ ids: [] }`). En attendant : limiter le nombre d'appels simultanés, utiliser `Promise.allSettled`, toujours invalider, et annoncer « 8 réussis, 2 échoués ».

### P1.5 Trop de requêtes à l'ouverture d'un écran

- **`CustomerPage`** : le batch couvre 6 modules. Les 8 autres (tarifs, messagerie, règles des lieux, profil IA, coachs, contrats clients, commandes, tickets IA) partent séparément. Un administrateur déclenche donc une dizaine de requêtes. Les ajouter au batch, ou ne les charger que lorsqu'ils deviennent visibles.
- **`ProductPage:341-372`** : le batch ne contient qu'une seule liste et attend la fin du chargement du produit. Il n'apporte rien : utiliser la table directement.
- **Réservations en attente** : trois clés pour une information proche (menu, compteur d'accueil, module d'accueil). Partager un hook pour les deux compteurs, avec les mêmes filtres.
- **Menu latéral** : deux requêtes toutes les 30 secondes, sur tous les écrans. Passer par un événement socket, avec un intervalle plus long en secours.

### P1.6 Listes incomplètes ou trop grosses

- `getCustomersListRequest` ne renvoie que 100 clients, sans prévenir. Elle est utilisée dans 30 autres fichiers, surtout dans des sélecteurs. Une version paginée existe déjà : `getCustomerFilterOptionsRequest`.
- `PartnershipsPage:38` demande 500 lignes, `getDeviceTypesRequest` 400, `getCustomerClassTypesRequest` 200 : au-delà, les éléments disparaissent.
- Filtrage et pagination dans le navigateur : `rooms/api.ts`, `coaches/api.ts`, `integrations/api.ts`, `UserPage.tsx:164` et `:221`, `PartnershipsPage.tsx:63`. Acceptable pour une petite liste bornée (salles d'un lieu), à éviter ailleurs.

**À faire :** créer un `CustomerSelect` partagé avec recherche et pagination serveur, puis remplacer les usages un par un.

### P1.7 Adresse de l'API lue dans 6 fichiers

`import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api'` est copié dans `api-client.ts`, `StorefrontPage`, `BookingPortalPage`, `AssistantChatWidget`, `UnsubscribePage` et `KitchenBoardPage`. Si la variable manque, la production appelle `localhost` sans erreur au build.

**À faire :** créer `src/config/env.ts`, qui lit et valide toutes les variables `VITE_*`, puis supprimer les autres lectures.

---

## P1 : styles

### P1.8 Le thème n'est pas centralisé

| Mesure | Valeur |
| --- | --- |
| CSS | 4 716 lignes, 11 fichiers |
| Couleurs hex dans TS/TSX | 151, dans 23 fichiers |
| Classes de palette (`bg-red-500`...) | 350, dans 50 fichiers |
| Valeurs arbitraires (`w-[37px]`...) | 688 |
| `KitchenBoardPage.css` | 2 043 lignes, 134 couleurs différentes |

Une partie des valeurs arbitraires est légitime dans les primitives shadcn et les emails.

Le même thème crème et terracotta est défini plusieurs fois :

- `public-luna-theme.css:9` avec `--public-*`, puis **dans le même fichier** ligne 181 avec `--ca-*` et les mêmes valeurs ;
- les variables `--booking-*` et `--store-*`, qui renvoient aux précédentes ;
- en dur dans `KitchenBoardPage.css`, `storefront.css` et `booking-portal.css`.

`public-luna-theme.css` redéfinit aussi 47 classes de `storefront.css` et 29 de `booking-portal.css`. Le rendu dépend donc de l'ordre des imports.

**À faire :**
1. Dans `index.css`, séparer palette, tokens de sens et classes Tailwind (modèle dans `AGENTS.md`). Ajouter `success`, `warning`, `info` et leurs surfaces.
2. Créer un thème `[data-theme='warm']` qui redéfinit ces mêmes tokens.
3. Remplacer `--public-*`, `--ca-*`, `--booking-*` et `--store-*` par ces tokens.
4. Fusionner chaque règle redéfinie au même endroit, puis réduire les CSS de page en utilisant les composants partagés.

Faire une capture avant et après chaque écran.

### P1.9 Couleurs de statut copiées partout

La combinaison verte « actif » est réécrite dans 19 fichiers (`bg-green-100 text-green-800` ou `border-green-200 text-green-800`). Un même statut n'a pas la même couleur partout : « Confirmed » est vert foncé dans `BookingListCard.tsx:108` et vert clair dans `StatusPill`.

Concernés notamment : `OrganizationStatusBadge`, `UserStatusBadge`, `ContractSlaBadge`, `StatusPill`, `DeviceStatus`, et les colonnes produits, contrats, appareils, médias, campagnes et commandes.

**À faire :** ajouter les variantes `success`, `warning`, `danger`, `info`, `neutral` à `components/ui/badge.tsx`. Chaque domaine garde seulement une table statut → variante + libellé.

### P1.10 Mode sombre à moitié actif

`index.css:190` réagit au réglage du système et change `--border`, `--accent`, `--text` et `--bg`. Le reste du thème sombre dépend de la classe `.dark`, que rien n'ajoute dans `src`. Sur un appareil en mode sombre, le fond reste clair mais les bordures deviennent foncées et l'accent violet.

**À faire :** supprimer ce bloc `prefers-color-scheme`, reste du modèle Vite, et fixer `color-scheme: light`. Ajouter un vrai mode sombre plus tard, avec un seul déclencheur.

### P1.11 Polices

- DM Sans est embarquée deux fois : fichiers locaux (`font.scss`) et paquet `@fontsource-variable/dm-sans`. Le thème utilise `'DM Sans'`, donc le paquet, qui déclare `'DM Sans Variable'`, ne sert pas.
- Figtree et Caprasimo sont chargées depuis Google, et leurs noms sont répétés dans les règles CSS.

**À faire :** garder une seule source pour DM Sans, embarquer les deux autres, n'utiliser que `--font-body` et `--font-title`.

---

## P2 : factorisation

### P2.1 Copies à supprimer

| Copie | À faire |
| --- | --- |
| Changement de mot de passe : `AccountPage.tsx` et `EditUserDetailsForm.tsx`, même logique (un commentaire l'assume) | Un `ChangePasswordForm`, le cadre restant dans la page |
| Confirmation « Discard changes? » : 13 fichiers | Un hook `useFormDrawer()` qui gère l'état modifié et la confirmation |
| `ClassScheduleCreateDrawer` et `ClassScheduleEditDrawer` | Un formulaire commun, avec valeurs initiales et action d'envoi |
| `CreateClassTypeDrawer` et `ClassTypeEditDrawer` | Même principe |
| Groupes d'appareils et de magasins : services, drawers, pages | Un service et un drawer paramétrés, si les magasins sont encore utilisés |
| `CustomerPermissionTab` et `UserPermissionsStep` | Un éditeur de permissions commun |
| `CustomerIntegrationsModule` et `IntegrationsPage` | Colonnes et actions communes |
| `MediaForm` et `MediaCampaignForm` | Champs communs |

Ne pas créer un formulaire universel plein d'options. Partager ce qui est réellement identique.

### P2.2 Formatage

Montants, dates et tailles sont reformatés localement : 90 appels à `Intl.NumberFormat` ou `toLocale*String` dans 45 fichiers, avec des locales différentes (`undefined`, `fr-FR`, `en-US`, `en-GB`). Un même montant peut donc s'afficher différemment d'un écran à l'autre.

- Montants : `OrderPage`, `OrderRefundDialog`, `KitchenBoardPage`, `KitchenCartEditor`, `PartnerSettlementManager`, `order-columns`, `StorefrontPage`, `BusinessOverviewDashboard`, `ProductScopeCell`, `PricingOptionScopeCell`.
- Dates : `OrderPage`, `BookingPage`, `media-ui`, `ClassSessionPage`, `AiSupportIssuesPage`, alors que `utils/date-utils.ts` existe.
- Tailles : `CreateContractForm`, `DeviceTypeDocumentationDrawer`, `file-input`, `media-ui`.

**À faire :** `utils/money-utils.ts` avec `formatMoney(value, currency, locale?)`, un seul `formatFileSize`, et `date-utils` partout. Conserver le fuseau du lieu pour les cours.

### P2.3 Code mort

Aucun import trouvé pour ces fichiers :

- `src/App.css` (modèle Vite)
- `src/pages/app/StorePage.tsx`, `StoresPage.tsx` (les routes `/stores` redirigent vers `/locations`)
- `src/pages/app/ClassSessionsDayPage.tsx`
- `src/features/customers/components/CustomerUsersTable.tsx`, `CustomerStoresTable.tsx`
- `src/features/users/components/user-drawer-steps/mock-organization-tree.ts`
- `src/components/team-switcher.tsx`, `section-cards.tsx`, `create-menu.tsx`, `chart-area-interactive.tsx`, `nav-secondary.tsx`
- `src/lib/index.ts`, `src/types/object-type.ts`, `src/types/permission.ts`

Environ 2 000 lignes. **Demander confirmation avant de supprimer `ClassSessionsDayPage`** : c'est un écran complet, peut-être mis de côté volontairement.

Des classes des CSS publics semblent aussi inutilisées, mais certains noms sont construits dynamiquement (`kitchen-lane-${...}`). Vérifier une par une.

### P2.4 Fichiers trop gros

36 fichiers dépassent 400 lignes. Priorités :

| Fichier | Lignes | Découpage |
| --- | --- | --- |
| `BookingPortalPage.tsx` | 1 659 | API et hooks, connexion, calendrier, offres, compte |
| `data-table.tsx` | 1 381 | filtres, barre d'outils, corps, version asynchrone |
| `MessagesPage.tsx` | 1 314 | liste, éditeur, destinataires, brouillon |
| `KitchenBoardPage.tsx` | 1 292 | hook temps réel, colonnes, carte, détail |
| `DeviceTypeConfigDrawer.tsx` | 1 217 | une section par composant |
| `StorefrontPage.tsx` | 958 | catalogue, panier, paiement, identité |

Le portail et la boutique partagent déjà `PublicBookingControls`. Étendre ce partage à la connexion et aux appels publics.

### P2.5 Boutons et champs natifs

147 `<button>` dans 20 fichiers et 114 `<input>` dans 38 fichiers, hors `components/ui`. Les plus concernés : `KitchenBoardPage` (40 boutons), `BookingPortalPage` (39), `StorefrontPage` (24), `CoachPayrollPage` (12).

**À faire :** utiliser `Button`, `TextInput` et `SelectInput` lors de la refonte de chaque écran. Un élément natif reste valable pour un champ caché, un sélecteur de fichier ou une carte entièrement cliquable.

---

## P3 : qualité

- **Lint : 222 erreurs et 56 avertissements.** Exclure d'abord `android/`, `ios/` et `.ota` dans `eslint.config.js`, car ESLint analyse des fichiers générés. Traiter ensuite `set-state-in-effect` (92), `exhaustive-deps` (45) et `purity` (15).
- **Traductions :** seul le portail de réservation utilise i18n. La boutique, la cuisine et la bannière OTA gèrent leur langue à la main ; le reste est en anglais dans le code.
- **Pas de tests.** Commencer par les fonctions sans interface : clés de cache, permissions, montants, panier.
- **Contrôles automatiques :** le déploiement lance déjà `tsc` via `npm run build`. Y ajouter ESLint une fois les erreurs traitées, puis une règle qui refuse les nouvelles couleurs en dur.

---

## Plan

| # | Tâche | Terminé quand |
| --- | --- | --- |
| 1 | P0.1 build | `npx tsc -b` sans erreur |
| 2 | P0.2 hooks | Aucune erreur `rules-of-hooks` |
| 3 | P0.3 changement d'organisation | Aucune ancienne donnée visible avec un réseau lent |
| 4 | P1.7 `config/env.ts` | `import.meta.env` dans un seul fichier |
| 5 | P2.3 code mort | Build correct, fichiers confirmés supprimés |
| 6 | P1.10 mode sombre, P1.11 polices | Même rendu en mode système clair et sombre |
| 7 | P1.8 étape 1, puis P1.9 badges | Plus aucune couleur de statut dans les features |
| 8 | P2.2 formatage | Plus de `formatMoney` ni `formatDate` locaux |
| 9 | P1.1 clés, puis P1.2 cache | Plus de clé en dur ; retour sur une liste récente sans requête |
| 10 | P1.3 lectures dans des effets | Rouvrir un drawer ne refait pas les appels récents |
| 11 | P1.6 `CustomerSelect`, P1.5 pages | Le 101e client est accessible ; moins de requêtes sur `CustomerPage` |
| 12 | P2.1 copies | Une seule version de chaque formulaire |
| 13 | P1.8 thème public et cuisine, P2.4, P2.5 | Changer `--primary` et `--font-title` suffit à changer le thème |
| 14 | P1.4 actions groupées | Une requête par action, après ajout des routes au backend |

## Méthode et limites

- Lancés : `tsc -b`, ESLint sur tout le projet, `jscpd` sur `src` (blocs d'au moins 8 lignes et 70 tokens), recherches ciblées, puis lecture des passages cités.
- `jscpd` ne voit que les copies presque identiques. Les styles et formateurs réécrits un peu différemment lui échappent : le 2,15 % sous-estime la répétition réelle.
- L'application n'a pas été lancée. Les requêtes en trop et les problèmes d'affichage viennent de la lecture du code : les confirmer dans l'onglet réseau et à l'écran avant et après correction.
- Les totaux sont des recherches de texte. Ils donnent un ordre de grandeur et une base de comparaison.
