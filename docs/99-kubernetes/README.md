# Kubernetes

These manifests are community supported and not tested against every cluster setup. They run one ExpenseOwl pod as a StatefulSet named `expenseowl`, with its data on the `expenseowl-pvc` claim. The claim's `config/` folder is mounted at `/config` and its `data/` folder at `/data`.

## Apply

An existing install moves its files before applying the new StatefulSet, as in [Upgrading from one data directory](../06-data-and-backup.md#upgrading-from-one-data-directory).

Run the commands from the repository root, in this order:

```bash
kubectl apply -f docs/99-kubernetes/_namespace.yml
kubectl apply -f docs/99-kubernetes/Expenseowl-pvc.yml
kubectl apply -f docs/99-kubernetes/Expenseowl-StatefulSet.yml
kubectl apply -f docs/99-kubernetes/Expenseowl-svc.yml
kubectl apply -f docs/99-kubernetes/Expenseowl-ingress.yml
```

## First run

The pod prints a one-time setup token on its first start. Read it from the pod log:

```bash
kubectl logs -n expenseowl expenseowl-0 | grep setup_token
```

To open the app without the ingress, forward the port and visit `http://localhost:8080`:

```bash
kubectl port-forward -n expenseowl pod/expenseowl-0 8080:8080
```

The rest of the first run is the same as any other install. It is covered in [01-first-run.md](../01-first-run.md).

## Things to change

- **Storage class:** `Expenseowl-pvc.yml` asks for `local-path`. Change `storageClassName` to a class your cluster offers.
- **Ingress host:** `Expenseowl-ingress.yml` routes `expenseowl.localhost`. Change `host` to your domain.
- **HTTPS:** Sign-in needs HTTPS on any address other than `localhost`, so the ingress needs TLS. [05-exposing.md](../05-exposing.md) covers why.
- **Trusted proxies:** The ingress controller's address is not in the default `-trusted-proxies` range, so the Activity log shows the controller's address instead of the client's. To fix it, add `args` to the container with the pod network CIDR. `args` replaces the image's default arguments, so it repeats them:

  ```yaml
  args: ["-config", "/config", "-data", "/data", "-listen", "0.0.0.0:8080", "-trusted-proxies", "10.42.0.0/16"]
  ```

  Replace `10.42.0.0/16` with your cluster's pod CIDR.
- **Image tag:** The StatefulSet pulls `tanq16/expenseowl:latest` with `imagePullPolicy: Always`, so a pod restart can upgrade it. Pin a version tag to control upgrades.
- **Replicas:** Keep `replicas: 1`. ExpenseOwl keeps its state in files on one volume and does not support several pods sharing it.
