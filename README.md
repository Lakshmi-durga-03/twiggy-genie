# 🍽️ Twiggy Genie

**AI-Powered Food Ordering Assistant**

Twiggy Genie is an AI-powered food ordering application that helps users discover restaurants, explore menus, manage their cart, place orders, and track deliveries through a conversational interface.

## Features

- User registration and login
- User profile and food preference management
- Restaurant discovery
- Menu browsing
- Dietary and allergen-based filtering
- Budget-aware food recommendations
- Add items to cart and view cart
- Order preview and confirmation
- Order placement
- Order tracking
- Order cancellation

## Technology Stack

- **Frontend:** Next.js, React, TypeScript
- **Backend:** Next.js API Routes
- **Database:** Neon PostgreSQL
- **AI:** Google Gemini API
- **Integration:** Model Context Protocol (MCP)
- **Deployment:** Vercel

## MCP Tools

Twiggy Genie uses eight MCP tools:

1. `search_restaurants`
2. `get_menu`
3. `add_to_cart`
4. `view_cart`
5. `preview_order`
6. `place_order`
7. `track_order`
8. `cancel_order`

## Getting Started

### Prerequisites

- Node.js
- npm
- PostgreSQL database (Neon)
- Google Gemini API key

### Installation

Clone the repository:

```bash
git clone https://github.com/Lakshmi-durga-03/twiggy-genie.git
cd twiggy-genie
```

Install dependencies:

```bash
npm install
```

### Environment Variables

Create a `.env.local` file in the project root and configure the required environment variables.

Refer to the environment variable names used in the project source code. Do not commit API keys, database credentials, or authentication secrets.

### Run the Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Project Deployment

The application is deployed using Vercel.

**Live Application:** https://twiggy-genie-pi-six.vercel.app

## Repository

**GitHub:** https://github.com/Lakshmi-durga-03/twiggy-genie