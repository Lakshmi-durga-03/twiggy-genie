# Twiggy Genie - System Architecture

## 1. Project Overview

Twiggy Genie is an AI-powered food ordering assistant that helps users discover restaurants, explore menus, manage carts, place orders, and track order status through a conversational interface.

The application uses Google's Gemini API for natural language interaction, the Model Context Protocol (MCP) for tool integration, and PostgreSQL for persistent data storage.

## 2. Technology Stack

| Component | Technology |
|---|---|
| Frontend | Next.js 16, React 19 |
| Programming Language | TypeScript |
| Backend | Next.js API Routes |
| AI Model | Gemini 3.5 Flash Lite |
| AI Tool Integration | Model Context Protocol (MCP) |
| Database | PostgreSQL (Neon) |
| Database Driver | node-postgres (`pg`) |
| Styling | Tailwind CSS 4 |
| Deployment | Vercel |

## 3. High-Level Architecture

The application follows a client-server architecture.

**Request flow:**

1. The user interacts with the Twiggy Genie frontend.
2. The frontend sends requests to Next.js API routes.
3. The chat API communicates with the Gemini API.
4. Gemini selects the appropriate MCP tools when required.
5. The chat API connects to the MCP server using Streamable HTTP.
6. The MCP server executes the requested operations.
7. PostgreSQL stores and retrieves application data.
8. Results are returned to Gemini and then displayed in the frontend.

## 4. Frontend Architecture

Main frontend file:

- `app/page.tsx` â€“ Main user interface, authentication state, chat interface, profile preferences, cart interactions, and order confirmation.

Other frontend files:

- `app/layout.tsx` â€“ Root application layout.
- `app/globals.css` â€“ Global styling.
- `app/favicon.ico` â€“ Application favicon.

## 5. Backend API Structure

The application uses Next.js API routes.

| API Route | Responsibility |
|---|---|
| `/api/auth/signup` | User registration |
| `/api/auth/login` | User login |
| `/api/auth/logout` | User logout |
| `/api/auth/me` | Restore authenticated session |
| `/api/profile` | User profile and preferences |
| `/api/chat` | Gemini conversation and MCP integration |
| `/api/cart` | Cart operations |
| `/api/confirm` | Explicit order confirmation |
| `/api/orders` | Order-related operations |
| `/api/restaurants/search` | Restaurant search |
| `/api/dishes/search` | Dish search |
| `/api/health` | Health check |
| `/api/eval/token` | Evaluation token endpoint |
| `/mcp` | MCP server endpoint |

## 6. MCP Server Architecture

The MCP server is implemented in:

`app/mcp/route.ts`

It exposes eight tools:

| Tool | Responsibility |
|---|---|
| `search_restaurants` | Search restaurants by location and preferences |
| `get_menu` | Retrieve available dishes |
| `add_to_cart` | Add dishes to the active cart |
| `view_cart` | Retrieve cart contents |
| `preview_order` | Validate and preview an order |
| `place_order` | Place an explicitly confirmed order |
| `track_order` | Retrieve and update order status |
| `cancel_order` | Cancel eligible orders |

The MCP server validates user context and applies dietary, allergen, location, and order-related restrictions.

## 7. AI Integration

The chat backend is implemented in:

`app/api/chat/route.ts`

It integrates with the Gemini API using the `generateContent` endpoint.

The application uses Gemini function calling to connect natural language requests with MCP tools.

The backend retrieves available MCP tool definitions and converts them into Gemini function declarations.

Order placement is protected by an explicit confirmation workflow.

## 8. Database Architecture

The application uses PostgreSQL through the `pg` package.

Database connection:

`lib/db.ts`

Database schema:

`db/schema.sql`

### Main documented tables

**restaurants**

Stores restaurant information, including:

- Restaurant ID
- Name
- City
- Cuisine
- Description
- Location coordinates
- Rating
- Availability
- Price category

**dishes**

Stores menu information, including:

- Dish ID
- Restaurant ID
- Name
- Vegetarian category
- Jain-friendly status
- Spice level
- Allergens
- Price
- Preparation time
- Rating

The `restaurant_id` field establishes a foreign-key relationship between dishes and restaurants.

Additional application tables used by the backend include users, sessions, carts, cart_items, confirmations, orders, and order_items.

## 9. Authentication and Session Management

Authentication utilities are implemented in:

- `lib/auth.ts`
- `lib/session.ts`

The application supports:

- User registration and login.
- Password hashing using scrypt.
- Session tokens stored as SHA-256 hashes.
- Cookie-based session authentication.
- Session expiry after 30 days.
- HMAC-SHA256 signed tokens for MCP authentication.

## 10. User Preferences and Safety

The application stores user preferences such as:

- Dietary preference.
- Food allergens.
- City.
- Budget.
- Delivery address.

Restaurant and menu operations use these preferences to filter results and validate food selections.

Order validation checks dietary restrictions, allergens, restaurant availability, and location.

## 11. Order Management Workflow

The order workflow follows these stages:

1. Discover restaurants.
2. Browse restaurant menus.
3. Add dishes to the cart.
4. View cart contents.
5. Preview and validate the order.
6. Obtain explicit user confirmation.
7. Place the order.
8. Track order status.
9. Cancel eligible orders.

Order previews create time-limited confirmations. The backend validates confirmation ownership, expiry, and cart integrity before placing an order.

Orders exceeding â‚¹2,000 require a separate explicit confirmation.

## 12. Project Directory Structure

```text
twiggy-genie/
├── app/
│   ├── api/
│   │   ├── auth/
│   │   ├── cart/
│   │   ├── chat/
│   │   ├── confirm/
│   │   ├── dishes/
│   │   ├── eval/
│   │   ├── health/
│   │   ├── orders/
│   │   ├── profile/
│   │   └── restaurants/
│   ├── mcp/
│   ├── globals.css
│   ├── layout.tsx
│   └── page.tsx
├── db/
│   └── schema.sql
├── lib/
│   ├── auth.ts
│   ├── db.ts
│   └── session.ts
├── ARCHITECTURE.md
├── README.md
└── package.json
```

## 13. Deployment

The application is deployed using Vercel.

Production URL:

https://twiggy-genie-pi-six.vercel.app

Source code:

https://github.com/Lakshmi-durga-03/twiggy-genie

Sensitive configuration values are maintained through environment variables and should not be committed to the public repository.

### Architecture Diagram

```mermaid
flowchart TD
    A[User] --> B[Next.js Frontend]
    B --> C[Next.js API Routes]
    C --> D[Gemini API]
    D --> E[MCP Client]
    E --> F[MCP Server]
    F --> G[Authentication and Validation]
    G --> H[PostgreSQL - Neon]
    H --> F
```



## 14. Design Decisions and Trade-offs

### Next.js
**Decision:** Use Next.js for the frontend and API routes.

**Trade-off:** Keeping frontend and backend in one project simplifies development and deployment, but creates tighter coupling between application layers.

### Neon PostgreSQL
**Decision:** Use Neon PostgreSQL for persistent relational data.

**Trade-off:** SQL provides structured relationships and data consistency, while requiring database connection and deployment configuration.

### Model Context Protocol (MCP)
**Decision:** Expose food-ordering operations through eight MCP tools.

**Trade-off:** MCP enables integration with AI assistants, but requires careful tool schemas, authentication, validation, and confirmation handling.

### Google Gemini API
**Decision:** Use Gemini for conversational food-ordering interactions.

**Trade-off:** It enables natural-language interaction, but depends on external API availability and requires validation of AI-generated actions.

### Vercel
**Decision:** Deploy the application using Vercel.

**Trade-off:** It simplifies deployment and hosting, while introducing dependence on the hosting platform and its configuration.

