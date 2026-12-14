**NOTE:** The Kubernetes specification here is community supported and not actively tested against every cluster setup.

Apply the manifests in order:

```bash
kubectl apply -f kubernetes/_namespace.yml
kubectl apply -f kubernetes/Expenseowl-pvc.yml
kubectl apply -f kubernetes/Expenseowl-Deployment.yml
kubectl apply -f kubernetes/Expenseowl-svc.yml
kubectl apply -f kubernetes/Expenseowl-ingress.yml
kubectl port-forward pod/<pod-name> 8080:8080
```

Configuration, transactions, and attachments persist under `/data` on `expenseowl-pvc`.
