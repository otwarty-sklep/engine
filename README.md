# otwarty-sklep/engine

Darmowy silnik sklepu e-commerce z UCP (Universal Commerce Protocol). Produkty na GitHub, sklep na Cloudflare, widoczny dla agentów AI od dnia 1.

## Quickstart

```bash
# 1. Forkuj to repo
# 2. Edytuj produkty w data/schema.sql
# 3. Deploy:
wrangler d1 create otwarty-sklep-shop
wrangler d1 execute otwarty-sklep-shop --file=data/schema.sql
wrangler deploy
```

Twój sklep jest live. Agent AI łączy się przez `/.well-known/ucp`.

## UCP Endpointy

| Endpoint | Metoda | Opis |
|---|---|---|
| `/.well-known/ucp` | GET | Manifest — co ten sklep umie |
| `/discovery/search?q=buty` | GET | Szukaj produktów |
| `/discovery/products/:id` | GET | Szczegóły produktu |
| `/checkout-sessions` | POST | Utwórz koszyk |
| `/checkout-sessions/:id` | PATCH | Dane kupującego, shipping |
| `/checkout-sessions/:id/complete` | POST | Finalizuj zamówienie |
| `/orders/:id` | GET | Status zamówienia |

## Stack

- **Cloudflare Workers** — API + UCP endpoint
- **Cloudflare D1** — produkty, zamówienia (SQLite)
- **Cloudflare Pages** — storefront (do zrobienia)
- **UCP** — otwarty standard agentowego handlu (Google+Shopify)

## Koszt

0 zł. Cloudflare free tier: 100k requests/dzień, 5 GB D1.

## Licencja

MIT
