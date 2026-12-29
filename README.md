CleanSlate
CleanSlate is a web-based expungement intake and case management platform designed to streamline eligibility screening, intake collection, payment processing, and case tracking for record-clearing services.

Features
Multi-step client intake workflow
State-based eligibility screening
Secure information collection
Notion CRM integration
Stripe Checkout payment processing
Case and submission tracking
Automated intake storage
Responsive Next.js front end
Technology Stack
Frontend
Next.js
React
TypeScript
Tailwind CSS
Integrations
Notion API
Stripe Checkout
Railway-hosted Intake API
Deployment
Frontend: Vercel
Backend API: Railway
Intake Workflow



Plain Text
Client Intake Form (personal and case information first)
        ↓
Free intake submission
        ↓
Notion Record Creation + Railway intake sync
        ↓
Eligibility screening
        ↓
If likely eligible: personal payment link emailed
        ↓
Stripe Checkout from /pay
        ↓
Payment Confirmation
Environment Variables
Copy `.env.example` to `.env.local`. Names only are listed there. Do not put real keys in the repo.

The app reads `NOTION_DATA_SOURCE_ID`, not `NOTION_DATABASE_ID`. `INTAKE_SERVICE_TOKEN` must match `SERVICE_TOKEN` on the Railway backend. `NEXT_PUBLIC_BASE_URL` is the public origin of this app (`https://apply.my-clean-slate.com`), not the Squarespace site at `https://www.my-clean-slate.com`. Set `PAYMENT_LINK_SECRET` before promoting a build that emails personal payment links. `RESEND_API_KEY` is used for those emails and for the existing payment-confirmation email. Set `FOUNDER_COMP_SECRET` before using the private founder-comp page at `/founder/comp`. If that secret is missing, founder-comp access stays closed. Leave `STRIPE_AUTOMATIC_TAX` unset until Stripe Tax and the California registration are active; then set `STRIPE_AUTOMATIC_TAX=true` in Vercel so Checkout adds exclusive California sales tax on top of the service fee and collects a billing address. Court filing fees stay separate and are not taxed here.
Development
Install dependencies:




Shell
npm install
Run locally:




Shell
npm run dev
Build for production:




Shell
npm run build
Current Status
Implemented:

Intake form
Notion integration
Stripe Checkout integration
Confirmation page
Payment workflow
Production deployment preparation
Planned:

Enhanced intake automation
Additional state-specific workflows
Administrative dashboard
License
Copyright (c) 2026 My Clean Slate LLC

All rights reserved.
This software and associated documentation files are the proprietary
and confidential property of My Clean Slate LLC.
No part of this software may be copied, modified, distributed,
published, sublicensed, sold, or used without the express written
permission of My Clean Slate LLC.
Unauthorized reproduction or distribution of this software, in whole
or in part, is strictly prohibited.
For licensing inquiries, contact:  My Clean Slate LLC
Copyright © My-Clean-Slate LLC

## License
Proprietary Software
Copyright © 2026 My-Clean-Slate LLC.
All rights reserved.
License
Proprietary Software

CleanSlate

CleanSlate is a cloud-based expungement intake and case management platform designed to streamline eligibility screening, intake collection, payment processing, and case tracking for record-clearing services.

Features

• Multi-step client intake workflow
 • State-based eligibility screening
 • Secure information collection
 • Notion CRM integration
 • Stripe Checkout payment processing
 • Case and submission tracking
 • Automated intake storage
 • Responsive user experience

Technology Stack

Frontend • Next.js
 • React
 • TypeScript
 • Tailwind CSS

Integrations • Notion API
 • Stripe Checkout
 • Railway-hosted Intake API

Infrastructure • Vercel
 • Railway
 • GitHub

Architecture

Client
 ↓
 CleanSlate Frontend (Vercel)
 ↓
 Intake Processing
 ↓
 Notion Workspace
 ↓
 Stripe Payments
 ↓
 Case Workflow

Business Description

CleanSlate is a cloud-based software platform that helps individuals complete expungement and record-clearing intake forms, organize case information, track submissions, and securely process filing-fee payments through an automated workflow.

License

Proprietary Software

Copyright © 2026 My Clean Slate LLC. All rights reserved.



