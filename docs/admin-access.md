# Keeping the admin page private

The admin page is protected in layers. Use the first two on day one.

1. **Secret address (`FK_ADMIN_PATH`).** Set it to a long random slug, for example `FK_ADMIN_PATH=k7Qm-2xPzR9wLd`.
   The admin page then lives only at `https://your-app/k7Qm-2xPzR9wLd`. Visiting `/admin` shows the ordinary shop
   sign-in, like any unknown address. Letters, digits, `-` and `_`, 3 to 64 characters. This only hides the page;
   it is not a lock, so do not rely on it alone. Keep the address out of chats and screenshots.
2. **Two-step sign-in.** Turn it on in Settings > Two-step sign-in. This is the real lock: a stolen password is not enough.
3. **IP allow-list (`FK_ADMIN_ALLOWED_IPS`).** Optional, comma-separated, for example `203.0.113.9,198.51.100.4`.
   When set, both the page and every `/api/admin/*` call return a plain 404 to any other address. Home internet in
   Nepal usually has a changing IP, so only use this if yours is stable, or you will lock yourself out. To recover,
   clear the variable in Render and redeploy. Check that `FK_CLIENT_IP_HEADER` or `FK_PROXY_HOPS` is right first,
   or the app sees the proxy's address instead of yours.
4. **Cloudflare Access (strongest, free for small teams).** Put the domain on Cloudflare and add an Access policy for
   the admin path that allows only your email. The request is stopped at Cloudflare before it reaches Render. Keep the
   app's own admin login behind it.

Changing `FK_ADMIN_PATH` or `FK_ADMIN_ALLOWED_IPS` needs a redeploy and no rebuild.
