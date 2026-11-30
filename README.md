# Nour M Rezk — Portfolio

frontend/  → index.html, css/style.css, js/main.js, images/photo.jpg
backend/   → Node.js + Express (serves the site and handles contact messages)

## Run
    cd backend
    Copy-Item .env.example .env
    # Edit .env and set a private ADMIN_PASSWORD
    npm install
    npm start
Open http://localhost:3000; open http://localhost:3000/admin to manage projects.

Without MongoDB Atlas configured, contact messages are saved in backend/data/messages.json.
To replace the photo, overwrite frontend/images/photo.jpg.

## Contact message storage
Set the `MONGODB_URI` environment secret on the server to save contact form messages in MongoDB Atlas. `MONGODB_DB` is optional and defaults to `portfolio`; messages are stored in the `contact_messages` collection. Without `MONGODB_URI`, local development saves messages to `backend/data/messages.json`. Do not commit connection strings or database passwords.
## Portfolio admin
Open `/admin` on the running site to manage projects. Set `ADMIN_PASSWORD` as a server environment secret before signing in. Project changes use MongoDB Atlas when `MONGODB_URI` is set; otherwise they are saved in `backend/data/projects.json` for local development. Add project links one per line in the form `Label | https://...`. For a preview image, use an image URL or a path such as `images/project-preview.jpg`.

## Production deployment (Cloudflare Workers)

The production configuration serves the static CV and API from one Cloudflare Worker. Projects, contact messages, login sessions, and request limits use D1 so they survive Worker restarts. The Express server above remains available for local development.

Deployment needs a Cloudflare account with Workers and D1 enabled, a D1 database named `nour-cv`, and the Cloudflare CLI (`npx wrangler`). From the repository root:

1. Create the D1 database with `npx wrangler d1 create nour-cv` and copy its `database_id` into `wrangler.jsonc` in place of `CREATE_D1_DATABASE_BEFORE_DEPLOY`.
2. Apply the schema and starter project: `npx wrangler d1 migrations apply nour-cv --remote`.
3. Set the private admin password with `npx wrangler secret put ADMIN_PASSWORD` (enter it only in the CLI prompt; never commit it).
4. Publish the site with `npx wrangler deploy`.

The live URL is shown by Wrangler after deployment. The admin page is available at `/admin`. Keep `backend/.env` and local JSON data out of GitHub.

