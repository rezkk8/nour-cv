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
