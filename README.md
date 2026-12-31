# Firefly Library

A full-stack online bookstore built with **Next.js (Pages Router)**, **MongoDB/Mongoose**,
**NextAuth**, and **Tailwind CSS**. Users can browse a curated catalog of books, search and
filter by genre, manage a cart and favorites, place orders, and view their dashboard.
Administrators get a dedicated panel to manage inventory.

> 🔗 **Live demo:** _Not deployed yet — add your Vercel URL here after deploying (see [Deployment](#️-deployment-vercel))._

## ✨ Features

- **10+ interconnected pages**: Home, About, Contact, Login, Register, Dashboard, Admin,
  Products, Product Details, Profile, Cart, Favorites — plus bonus Search, FAQ, Terms and a
  custom 404.
- **Authentication & roles** with NextAuth: email/password (Credentials) + Google &
  Facebook OAuth, with `user`/`admin` roles enforced by server-side **middleware**.
- **Full CRUD** for **Products** (admin panel) and **Orders** (checkout + dashboard), plus
  create/delete **Favorites** and stored **Contact messages**.
- **MongoDB** via Mongoose with 5 models: `User`, `Product`, `Favorite`, `Order`, `Message`.
- **All Next.js data-fetching strategies**:
  - SSG + ISR — products list (`getStaticProps` + `revalidate`)
  - SSG + ISR — product details (`getStaticPaths` + `getStaticProps` + `revalidate`)
  - SSR — dashboard (`getServerSideProps`, per-user orders)
- **Forms with validation** using `react-hook-form` + `zod` (Contact, Login, Register,
  Profile) with inline error and success messages. The Contact form persists submissions to
  MongoDB (`POST /api/contact`) for admins to review.
- **State management** with React Context (`CartContext`, `AuthContext`), `useState`/
  `useEffect`, and custom hooks (`useBooks`, `useBook`).
- **Responsive UI** with Tailwind CSS (mobile / tablet / desktop) and shadcn/ui components.
- **Tests** with Vitest + React Testing Library (component + API route tests) and Playwright
  end-to-end tests (`e2e/`) for authentication, authorization, and the checkout flow.

## 🧱 Tech Stack

| Area | Technology |
|------|------------|
| Framework | Next.js 16 (Pages Router), React 18, TypeScript |
| Database | MongoDB + Mongoose |
| Auth | NextAuth (Credentials, Google, Facebook) |
| Styling | Tailwind CSS, shadcn/ui, framer-motion |
| Data/state | TanStack Query, React Context |
| Forms | react-hook-form + zod |
| Testing | Vitest, @testing-library/react |
| Hosting | Vercel |

## 🚀 Getting Started

### Prerequisites
- Node.js 18+ and npm
- A MongoDB database (local `mongod` or a free MongoDB Atlas cluster)

### Installation

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables
cp .env.example .env.local
# then edit .env.local with your values (see table below)

# 3. Start the dev server
npm run dev
```

Open <http://localhost:3000>. On first load the products API seeds the database from the
built-in catalog (`src/data/books.ts`) if the collection is empty.

### Available scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start the development server |
| `npm run build` | Production build |
| `npm start` | Run the production build |
| `npm run lint` | Lint the project (ESLint) |
| `npm run lint:fix` | Lint and auto-fix |
| `npm test` | Run the Vitest unit/API test suite |
| `npm run test:watch` | Run unit tests in watch mode |
| `npm run test:e2e` | Run the Playwright end-to-end tests |

## 🔐 Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `MONGODB_URI` | ✅ | MongoDB connection string |
| `NEXTAUTH_SECRET` | ✅ | Session signing secret (`openssl rand -base64 32`) |
| `NEXTAUTH_URL` | ✅ | App base URL (`http://localhost:3000` in dev, Vercel URL in prod) |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | optional | Google OAuth login |
| `FACEBOOK_CLIENT_ID` / `FACEBOOK_CLIENT_SECRET` | optional | Facebook OAuth login |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` / `EMAIL_FROM` | optional | SMTP for password-reset emails. If unset, reset links are logged to the server console. |
| `STRIPE_SECRET_KEY` / `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | for checkout | Stripe test keys (see [Payments](#payments-stripe)) |
| `STRIPE_WEBHOOK_SECRET` | for checkout | Stripe webhook signing secret |

To make a user an admin, set their `role` field to `"admin"` in the `users` collection.

### Setting up Google / Facebook OAuth

OAuth sign-in buttons appear on the Login/Register pages. The providers are only
activated when their credentials are present in the environment (otherwise the buttons
return a configuration error instead of crashing the app). To enable them:

- **Google** — create an OAuth client at
  [Google Cloud Console → Credentials](https://console.cloud.google.com/apis/credentials).
  Add an Authorized redirect URI of `${NEXTAUTH_URL}/api/auth/callback/google`
  (e.g. `http://localhost:3000/api/auth/callback/google`). Put the client ID/secret in
  `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`.
- **Facebook** — create an app at
  [Meta for Developers](https://developers.facebook.com/) → Facebook Login. Add a valid
  OAuth redirect URI of `${NEXTAUTH_URL}/api/auth/callback/facebook`. Put the app ID/secret
  in `FACEBOOK_CLIENT_ID` / `FACEBOOK_CLIENT_SECRET`.

On first OAuth sign-in a matching user is auto-created in MongoDB (keyed by email) so
favorites and orders work the same as for email/password accounts.

### Password reset (email)

"Forgot your password?" on the Login page sends a reset link. The token is random,
SHA-256-hashed in the DB, single-use, and expires after 1 hour. To send real email via
Gmail:

1. Enable 2-Step Verification on your Google account, then create an **App Password**
   (Google Account → Security → App passwords).
2. Set `SMTP_USER` to your Gmail address and `SMTP_PASS` to the 16-character App Password
   (defaults: `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`).

If `SMTP_USER`/`SMTP_PASS` are empty, the reset link is logged to the server console
instead — so the flow is fully testable locally without an email provider.

### Payments (Stripe)

Checkout uses Stripe's embedded **Payment Element**. The flow: `/cart` → `/checkout`
creates a PaymentIntent (amount recomputed **server-side** from DB prices), the user pays
on-page, and a **webhook** (`payment_intent.succeeded`) marks the order `paid`.

1. Grab your **test** keys from the
   [Stripe dashboard](https://dashboard.stripe.com/test/apikeys) and set
   `STRIPE_SECRET_KEY` (`sk_test_…`) and `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` (`pk_test_…`).
2. Forward webhooks locally with the [Stripe CLI](https://stripe.com/docs/stripe-cli):
   ```bash
   stripe listen --forward-to localhost:3000/api/stripe/webhook
   ```
   Copy the printed `whsec_…` into `STRIPE_WEBHOOK_SECRET`, then restart the dev server.
3. Pay with the test card **4242 4242 4242 4242**, any future expiry, any CVC/ZIP.

The order's `paymentStatus` flips to `paid` once the webhook is received; the dashboard
shows a Paid / Payment pending badge.

## 🗂️ Project Structure

```
src/
├── components/        # Reusable UI (Header, Footer, BookCard, shadcn/ui, ...)
├── context/           # CartContext, AuthContext
├── hooks/             # useBooks, useBook
├── lib/               # Server/infra + shared logic: mongodb, stripe, mailer, auth,
│                      #   rateLimit, checkout, validators, apiResponse, utils (cn)
├── models/            # Mongoose models: User, Product, Favorite, Order, Message, StripeEvent
├── pages/             # Routes + API routes
│   └── api/           # products, orders, favorites, contact, profile, checkout, stripe, auth
├── data/              # Seed catalog + categories
├── types/             # Ambient type augmentations (NextAuth session/JWT)
├── middleware.ts      # Role-based route protection
└── test/              # Vitest: api/, components/, context/, setup.ts
e2e/                   # Playwright end-to-end specs
```

### Architecture & conventions

- **Layered, not feature-foldered** — appropriate for the project's size. Dependency flow is
  one-directional: `pages` (routing/HTTP) → `lib` (logic/infra) → `models` (persistence).
- **API handlers** stay focused on HTTP concerns; shared domain logic lives in `lib/`
  (e.g. `checkout.ts` owns the atomic paid-order/inventory transition used by both the
  webhook and payment verification).
- **Auth** is enforced through `requireAuth` / `requireAdmin` (`lib/auth.ts`) in every
  protected API route; pages use middleware (redirects) and `getServerSideProps`.
- **API error responses** use a single shape — `{ error: string }` — via `lib/apiResponse.ts`
  (`methodNotAllowed`). Success responses return their data payload.
- **Validation** uses `zod` schemas in `lib/validators.ts`, mirrored by client form schemas.
- **Types** come from Mongoose `InferSchemaType`; `tsconfig` runs in `strict` mode.

## 🧪 Testing

```bash
npm test          # Vitest unit + API route tests
npm run test:e2e  # Playwright end-to-end tests
```

- **Unit/API** (`src/test/`): component tests (`Button`, `Footer`, `BookCard`, `CartContext`)
  and API route tests (`products`, `orders`, `checkout`, `auth`, `favorites`, `contact`).
- **End-to-end** (`e2e/`): authentication, authorization/route protection, and the checkout
  gate. The full authenticated payment flow is included but auto-skips unless a seeded
  database, a test user (`E2E_USER_EMAIL` / `E2E_USER_PASSWORD`), and Stripe test keys are
  present. Playwright boots the dev server automatically.

## ☁️ Deployment (Vercel)

1. Push the repository to GitHub.
2. Import the project in [Vercel](https://vercel.com/new).
3. Add all environment variables from the table above in **Project → Settings →
   Environment Variables** (set `NEXTAUTH_URL` to your Vercel domain).
4. Deploy. Vercel runs `npm run build` automatically.

## 📸 Screenshots

Drop image files into `docs/screenshots/` with the names below and they will render here.

| Home | Products |
|------|----------|
| ![Home](docs/screenshots/home.png) | ![Products](docs/screenshots/products.png) |

| Product Details | Dashboard |
|-----------------|-----------|
| ![Product Details](docs/screenshots/product-details.png) | ![Dashboard](docs/screenshots/dashboard.png) |

## 👥 Team

| Name | Role |
|------|------|
| _Name_ | _e.g. Frontend / Pages & UI_ |
| _Name_ | _e.g. Backend / API & Auth_ |
| _Name_ | _e.g. Database & Testing_ |
