# Kubernetes

These community-supported manifests run one ExpenseOwl pod as a StatefulSet, with `config/` and `data/` on the `expenseowl-pvc` claim.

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

Read the setup token from the pod log:

```bash
kubectl logs -n expenseowl expenseowl-0 | grep setup_token
```

To open the app without the ingress, forward the port and visit `http://localhost:8080`:

```bash
kubectl port-forward -n expenseowl pod/expenseowl-0 8080:8080
```

Then follow [First run](../01-first-run.md).

## Things to change

- **Storage class:** `Expenseowl-pvc.yml` asks for `local-path`. Change `storageClassName` to a class your cluster offers.
- **Ingress host:** `Expenseowl-ingress.yml` routes `expenseowl.localhost`. Change `host` to your domain.
- **HTTPS:** The ingress needs TLS, because [sign-in needs HTTPS or `localhost`](../05-exposing.md).
- **Trusted proxies:** **Activity** shows the ingress controller's address until the container gets `args` naming the pod network CIDR:

  ```yaml
  args: ["-config", "/config", "-data", "/data", "-listen", "0.0.0.0:8080", "-trusted-proxies", "10.42.0.0/16"]
  ```

  Replace `10.42.0.0/16` with your cluster's pod CIDR.
- **Image tag:** The StatefulSet pulls `tanq16/expenseowl:latest` with `imagePullPolicy: Always`, so a pod restart can upgrade it. Pin a version tag to control upgrades.
- **Replicas:** Keep `replicas: 1`. Several pods cannot share the data.
