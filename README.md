# DevMusings Blog

A multi-page tech blog by Dipro Saha with a Node.js backend. No `npm install` is needed: the server only uses Node's built-in modules.

## Run it

```
node server.js
```

Then open http://localhost:3000 (Node 18 or newer). Use another port with `PORT=4000 node server.js`.

## Pages

| URL | Page |
| --- | --- |
| `/` | Home |
| `/articles` | Articles with topic filter, search and pagination |
| `/guides` | Guides and tutorials |
| `/categories` | All topics |
| `/search` | Search everything |
| `/about` | About Dipro Saha |
| `/contact` | Contact form and icon links |
| `/register` and `/login` | Create an account and log in with email or username |
| `/write` | Logged-in users publish their own posts |
| `/post/<slug>` | A single article or guide with comments |
| `/admin` | Admin panel |

The header and footer live once in `public/partials/` and the server adds them to every public page.

## User accounts

Visitors sign up with name, username, email, password and optional phone, location and bio. Passwords are stored as salted scrypt hashes. Logged-in users can comment and write posts.

Every user post needs a visual: either **an icon** from the picker, or **one or more images** (up to 6, JPG, PNG or WebP). Images are resized in the browser and saved in `data/uploads/`.

## Admin panel

Open `/admin`. The default password is `admin123`. Change it right away in Admin, Settings, Admin password.

From the panel you can manage posts (create, edit, hide, feature, delete), categories, the top developers list, comments, contact messages, registered users, newsletter subscribers, and the site settings (Dipro's details, social links, About page text, quick facts and journey).

You stay inside the panel until you press **View website**. The browser's back button is blocked there. Note that a browser cannot completely stop someone from closing the tab or typing another address.

## Where the data lives

Everything is stored in `data/db.json`, and uploaded images in `data/uploads/`. Back up both folders to keep your content. Stop the server before editing the JSON by hand.

## Folder layout

```
server.js            backend and API
data/db.json         content and saved form data
data/uploads/        uploaded post images
public/              pages, css, js and shared partials
```
