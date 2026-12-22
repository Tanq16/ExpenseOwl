# Exposing ExpenseOwl

ExpenseOwl serves plain HTTP. Its session cookie is marked `Secure`, so browsers only keep it over HTTPS or on `localhost`. Reaching it from another device, even on a LAN, needs a reverse proxy in front that terminates HTTPS.

## What breaks without HTTPS

On `http://192.168.1.20:8080` or any other non-`localhost` HTTP address, the password is accepted but the app never gets past the sign-in page. The browser refused the cookie, so the next request has no session. The server log shows a successful sign-in, which hides the cause.

## Listen address

- **Binary:** The default `-listen 127.0.0.1:8080` only accepts connections from the same machine, which suits a proxy on that machine.
- **Container:** The image listens on `0.0.0.0:8080`. Publish the port on loopback with `-p 127.0.0.1:8080:8080` when the proxy runs on the host, so the plain HTTP port is not reachable from the network.

## Caddy

Caddy obtains a certificate for a public domain on its own:

```
expenseowl.example.com {
	reverse_proxy 127.0.0.1:8080
}
```

For a LAN-only name or an IP address, Caddy signs the certificate with its own local CA instead. Every device that opens the app has to trust that CA's root certificate first.

Caddy passes the `Host` header through and sets `X-Forwarded-For`, which is all ExpenseOwl needs.

## nginx

```nginx
server {
    listen 443 ssl;
    server_name expenseowl.example.com;

    ssl_certificate     /etc/ssl/expenseowl/fullchain.pem;
    ssl_certificate_key /etc/ssl/expenseowl/privkey.pem;

    client_max_body_size 100m;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
}
```

- **`client_max_body_size`:** A backup restore can be up to 100 MB and an attachment up to 10 MB. A lower limit makes nginx reject those uploads before they reach ExpenseOwl.
- **`Host`:** ExpenseOwl rejects form posts whose `Origin` does not match `Host` on browsers that do not send `Sec-Fetch-Site`. Passing the original `Host` keeps those browsers working.

## Paths

Serve ExpenseOwl at the root of its own host name. The app loads `/static/` and `/api/` from the root, so a sub-path such as `example.com/expenseowl/` does not work.

## Trusted proxies

ExpenseOwl uses `X-Forwarded-For` for one thing: the client address in the admin's **Activity** page and in the server log. It reads the header only when the direct connection comes from an address in `-trusted-proxies`, and then takes the last address in it.

- **Default:** `127.0.0.0/8,::1/128`, which covers a proxy on the same machine as the binary.
- **Proxy in another container or host:** Its address is not loopback, so every event shows the proxy's address. Add the proxy's address or network:

  ```bash
  ./expenseowl -trusted-proxies "127.0.0.0/8,::1/128,172.18.0.0/16"
  ```

  For Docker, `docker network inspect <network>` shows the subnet. Arguments after the image name replace the image's defaults, so they repeat `-config`, `-data`, and `-listen`:

  ```bash
  docker run -d --name expenseowl --network <network> \
    -v $HOME/.expenseowl/config:/config \
    -v $HOME/.expenseowl/data:/data \
    tanq16/expenseowl:latest \
    -config /config -data /data -listen 0.0.0.0:8080 -trusted-proxies "172.18.0.0/16"
  ```

  In a compose file, the same arguments go in `command:`.

A wrong value never blocks access. It only makes the recorded client address less useful.

## Installing as an app

ExpenseOwl can be installed as an app from the browser once it is served over HTTPS or on `localhost`. The installed app caches nothing, so it always runs the version the server has.
