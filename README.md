<p align="center">
  <img src="logo.jpg" alt="Carty" width="160">
</p>

# Carty

A free web app for keeping your football card collection on your phone.

**Live:** https://adam0mr7goat.github.io/carty/

## Why

A lot of people who collect football cards want a simple way to carry their collection with them, to look through it at work or show a friend what they have. I'm one of them. Most apps I found were made for Pokémon, and the few that worked for football were either not quite right or cost a lot. So I made Carty.

## What it does

- Keeps your cards in binders with 9 pockets per page, and you flip through the pages like a real binder
- Lets you move cards around and organise each binder however you want
- Scans a card with the camera, finds its edges and crops it straight, so you get the card without the table behind it
- Saves the player, team, season, set, number and rarity for each card
- Lets you search your whole collection
- Shows your stats: how many cards, binders and teams you have, and how long you've been collecting
- Lets you connect with friends by account email and see their card total after they accept
- Lets you choose one of four football player illustrations for your profile, synced with your account
- Can back up your collection to a file and restore it

## Using it on your phone

Open the link above on your phone. On iPhone, tap Share and then Add to Home Screen. On Android, open the Chrome menu and tap Add to Home screen. It then opens like a normal app.

## Your data

Accounts and collections are stored in Supabase and are available after signing in on another device. Each account can access only its own cards and binders. Friends see only the number of cards in your collection, and only after you accept their request. Card images are stored with their card records. The Account page can export and restore a JSON backup; keep a separate copy of important collections.

## Supabase setup

1. In the Supabase project, open **SQL Editor**, create a new query, paste `supabase-schema.sql`, and run it. If the project already has Carty tables, rerun the updated schema to add the friends feature; existing cards and binders are kept.
2. In **Authentication → URL Configuration**, set the Site URL and add this Redirect URL: `https://adam0mr7goat.github.io/carty/`.
3. Publish all files from this project to the GitHub Pages repository. Keep `db.js`, `stadium.js`, `scanner.js`, and `manifest.json` alongside `index.html`.
4. Open the live site, create an account, and confirm the email if prompted. Other users create their own accounts.
5. Sign in to your account and use **Account → Restore a backup** to import your previous Carty backup.

The Supabase browser key in `db.js` is the publishable key. Never put a Supabase secret or service-role key in this static site.

## Built with

Plain HTML, CSS and JavaScript. OpenCV.js for finding card edges, Supabase Auth and Postgres for account and collection sync, hosted on GitHub Pages.

---

MADE BY ADAM
