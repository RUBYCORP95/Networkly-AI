# Stock communautaire TESAMI

Depuis l’espace consultant, ouvrir **Stock communautaire**. Ajouter une référence du catalogue vérifié. Le stock est privé par défaut. Dans **Modifier et partager**, renseigner uniquement une ville, jamais une adresse précise. Le partage concerne tous les consultants validés et administrateurs. Le prix d’achat reste privé.

Une demande communique au propriétaire le contact fourni par le demandeur. Les parties conviennent directement du prix et des modalités. Aucun paiement ne transite par le module. Un échange réciproque exige deux transferts indépendants.

Une demande expire après 48 h. Son acceptation bloque les unités pour 48 h supplémentaires. La disponibilité est calculée à la lecture. Actualiser la page pour voir les changements. Après préparation pour retrait ou expédition, les unités restent bloquées jusqu’à la confirmation du destinataire. Une réception incrémente le stock existant du destinataire ou crée une fiche privée.

## Recette sur environnement isolé

1. Appliquer la migration 20261207120000_community_stock.sql après celles du catalogue. Vérifier la clé de service côté serveur.
2. Connecter deux consultants vérifiés dans deux navigateurs. Vérifier qu’une fiche privée reste invisible et que le prix d’achat ne figure jamais dans les données du réseau.
3. Partager une unité, la réserver, accepter puis annuler. Vérifier que l’unité redevient disponible.
4. Répéter jusqu’à la réception et comparer les exports des deux historiques.

Pour tester les règles SQL en mémoire depuis la racine du dépôt, exécuter les commandes suivantes.

```sh
npm install --no-save --package-lock=false @electric-sql/pglite@0.6.3
node tests/tesami-stock.mjs
```

## Limites du pilote

Les lectures sont bornées par la limite de lignes de Supabase. Prévoir la pagination avant utilisation à grande échelle. Les demandes conservent le contact. Définir la durée de conservation et la procédure de résolution des transferts bloqués avant ouverture publique. Les notifications externes, les équipes, la recherche géographique par rayon et les litiges restent à intégrer.
