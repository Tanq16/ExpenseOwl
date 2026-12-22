# Exposing ExpenseOwl

ExpenseOwl serves plain HTTP and marks its session cookie `Secure`. Reaching it from another device, even on a LAN, needs a reverse proxy that terminates HTTPS. Without one, the password is accepted but the app returns to the sign-in page.

## Listen address

- **Binary:** The default `-listen 127.0.0.1:8080` only accepts connections from the same machine, which suits a proxy on that machine.
- **Container:** The image listens on `0.0.0.0:8080`. Publish the port on loopback with `-p 127.0.0.1:8080:8080` when the proxy runs on the host, so the plain HTTP port is not reachable from the network.

## Caddy

Caddy gets a certificate for a public domain on its own:

```
expenseowl.example.com {
	reverse_proxy 127.0.0.1:8080
}
```

For a LAN name or IP address, Caddy uses its own local CA, whose root certificate every device has to trust.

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

- **`client_max_body_size`:** Backup restores reach 100 MB and attachments 10 MB.
- **`Host`:** Browsers without `Sec-Fetch-Site` have their form posts rejected unless `Host` matches `Origin`.

## Paths

Serve ExpenseOwl at the root of its own host name. A sub-path such as `example.com/expenseowl/` does not work.

## Trusted proxies

`-trusted-proxies` only affects the client address shown in **Activity** and the server log. ExpenseOwl takes it from `X-Forwarded-For` when the connection comes from a trusted address.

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

## Installing as an app

Browsers can install ExpenseOwl as an app over HTTPS or `localhost`. The app does not work offline.
