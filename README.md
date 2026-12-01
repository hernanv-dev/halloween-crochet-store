# Halloween Crochet Colombia — e-commerce platform

**Live site:** [halloweencrochet.com](https://www.halloweencrochet.com) · **Author:** Hernán Vega ([LinkedIn](https://www.linkedin.com/in/hernan-vega-dev))

An online store, admin panel and mobile admin app for a handmade crochet clothing business in Colombia. I designed, built, deployed and run it on my own. It has been in production since October 31, 2026, with real orders and payments, and it was approved as my capstone project for the Software Analysis and Development program at SENA.

> **About this repository.** This is the code of a live business that handles real customers and payments, so the full source stays private. This repo is a showcase: it holds a selection of real modules that show how I write code, and leaves out everything related to authentication, payments, API routes and customer data. I'm happy to walk through the full project, or give read access to the private repository, during a technical interview.

<p align="center">
  <img src="docs/screenshots/home-desktop.jpg" alt="Home page" width="62%">
  &nbsp;
  <img src="docs/screenshots/product-mobile.jpg" alt="Product page on a phone" width="26%">
</p>

## What it does

**Storefront**
- Catalog with filters, sorting and a search that understands accents, plurals, common misspellings and occasions ("beach outfit", "gift")
- Product page with a swipe gallery, color picker, size guide and a virtual try-on
- Delivery date estimate in Colombian business days, based on how busy the workshop is
- Cart, checkout and payments through Wompi (a Colombian payment gateway)
- Order tracking, product reviews with photos, and automatic date-based promotions
- SEO: meta tags rendered on the server for product and category pages, sitemap and product feed

**Admin panel (web) — more than 10 modules**
- Orders, products and images, categories
- Inventory: yarn, supplies, hardware, ready-to-ship pieces and material recipes per garment
- Workshop capacity: knitting queue vs. team hours, and which orders are at risk of being late
- Customers (one profile per customer, merged by ID, phone or email), coupons and promotions, reviews
- Abandoned checkouts, bank-transfer orders, income and expenses, analytics and sales origin

**Admin app (mobile)**
- React Native (Expo) with the same modules as the web panel, push notifications, fingerprint lock and over-the-air updates

## Tech stack

| Layer | Technologies |
|---|---|
| Backend | Node.js, Express 4, Sequelize, MySQL |
| Frontend | HTML, CSS and vanilla JavaScript (no framework), Pointer Events |
| Mobile | React Native, Expo Router, Expo Notifications + Firebase Cloud Messaging, EAS |
| Security | JWT in httpOnly cookies (web) and bearer tokens (app), bcrypt, helmet, hpp, rate limiting |
| Images | sharp (validation, EXIF/GPS removal, WebP, card-size variants) |
| Payments | Wompi with signature-verified webhooks |
| Infrastructure | Northflank (app and database), Cloudflare (domain and DNS), GitHub |
| Analytics | Google Analytics 4, Meta Pixel and the store's own analytics module |

## Architecture

```mermaid
flowchart LR
    subgraph Clients
        A["Storefront<br/>HTML · CSS · JS"]
        B["Admin panel<br/>(web)"]
        C["Admin app<br/>React Native"]
    end
    A --> D
    B --> D
    C --> D
    D["Express API<br/>Node.js"] --> E[("MySQL<br/>via Sequelize")]
    D --> F["Image storage<br/>sharp → WebP"]
    D <-->|"checkout + signed webhook"| G["Wompi"]
    D -->|"push notifications"| H["Expo / Firebase<br/>Cloud Messaging"]
    H --> C
```

One Express application serves the storefront's static files, renders SEO pages and exposes a REST/JSON API used by the storefront, the web admin panel and the mobile app.

## Design decisions

These are the choices I'd be glad to discuss in an interview:

1. **The client never decides the price.** Totals, discounts and shipping are recalculated on the server, and the amount actually charged is checked against the payment gateway before an order is created.
2. **Sessions that XSS can't steal.** The web panel's JWT moved from `localStorage` to an httpOnly, `SameSite=Strict` cookie. The mobile app uses a bearer token kept in the device's secure storage.
3. **A one-of-a-kind piece can't be sold twice.** Stock changes run inside database transactions with a row lock, and every change is written to an inventory history ([`stockPiezas.js`](samples/backend/utils/stockPiezas.js)).
4. **Dates that don't depend on the server.** Business days and Colombian holidays (including the Easter-based ones and those moved to Monday by law) are computed for any year in the `America/Bogota` time zone ([`diasHabiles.js`](samples/backend/utils/diasHabiles.js)). The storefront uses the same rules.
5. **The delivery promise comes from real capacity.** The knitting queue is compared with the team's hours to decide what the store can promise and which orders are at risk ([`capacidad.js`](samples/backend/utils/capacidad.js)).
6. **Uploaded images are checked by content, not by name.** They are re-encoded to WebP, stripped of GPS data and resized ([`imagenes.js`](samples/backend/utils/imagenes.js)).
7. **Two kinds of errors.** Business errors carry a message that is safe to show the customer ([`errorNegocio.js`](samples/backend/utils/errorNegocio.js)). Unexpected errors are logged on the server, and the client only gets a generic message.
8. **Hide, don't delete.** Hiding a category hides its products and restores exactly those later, without touching products an admin disabled by hand. Order history is never lost ([`categorias.controller.js`](samples/backend/controllers/categorias.controller.js)).

## Code samples

| File | What it shows |
|---|---|
| [`backend/utils/diasHabiles.js`](samples/backend/utils/diasHabiles.js) | Colombian business days and holidays for any year (Easter algorithm, Monday-moved holidays), time-zone safe |
| [`backend/utils/capacidad.js`](samples/backend/utils/capacidad.js) | Workshop capacity dashboard: queue, delivery risk, traffic light and missing hours. Pure functions, no database |
| [`backend/utils/imagenes.js`](samples/backend/utils/imagenes.js) | Image pipeline with sharp: content validation, auto-rotation, WebP, card-size version |
| [`backend/utils/stockPiezas.js`](samples/backend/utils/stockPiezas.js) | Stock changes inside transactions with row locks and an audit trail |
| [`backend/utils/errorNegocio.js`](samples/backend/utils/errorNegocio.js) | Business errors vs. unexpected errors |
| [`backend/utils/slugificar.js`](samples/backend/utils/slugificar.js) | URL-safe slugs (accent removal) shared by products and categories |
| [`backend/models/categorias.js`](samples/backend/models/categorias.js) | A Sequelize model with ENUMs and small model-level helpers |
| [`backend/controllers/categorias.controller.js`](samples/backend/controllers/categorias.controller.js) | Full CRUD with validation, a confirmation step (HTTP 409) and cascade hide/restore |
| [`frontend/galeria-producto.js`](samples/frontend/galeria-producto.js) | Product photo gallery: swipe, snap, infinite loop and mouse drag with Pointer Events |

The code and its comments are in Spanish, the language the business works in. These files are excerpts: they depend on models and helpers that aren't included, so they're meant to be read, not run.

## Screenshots

Admin screenshots come from a local copy. Customer details, money amounts and business figures are blurred on purpose.

**Storefront — catalog**

<p align="center"><img src="docs/screenshots/catalog-desktop.jpg" alt="Storefront catalog" width="85%"></p>

| Admin panel — modules | Orders: status timeline, delivery window and partial payments |
|---|---|
| ![Admin modules](docs/screenshots/admin-modules.jpg) | ![Order management](docs/screenshots/admin-orders.jpg) |
| **Workshop capacity: knitting queue vs. team hours** | **Inventory: yarn by color, minimums and purchases** |
| ![Workshop capacity](docs/screenshots/admin-capacity.jpg) | ![Inventory](docs/screenshots/admin-inventory.jpg) |
| **Product editor: photos, colors and discounts** | **Analytics with comparison to the previous period** |
| ![Product editor](docs/screenshots/admin-products.jpg) | ![Analytics](docs/screenshots/admin-analytics.jpg) |

## License

All rights reserved. The code is shared only so it can be reviewed as part of my portfolio.
