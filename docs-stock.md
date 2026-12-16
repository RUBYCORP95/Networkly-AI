# Stock communautaire TESAMI

Depuis l’espace consultant, ouvrir **Stock communautaire**. Ajouter une référence du catalogue vérifié. Le stock est privé par défaut. Dans **Modifier et partager**, renseigner uniquement une ville, jamais une adresse précise. Le partage concerne tous les consultants validés et administrateurs. Le prix d’achat reste privé.

Une demande communique au propriétaire le contact fourni par le demandeur. Les parties conviennent directement du prix et des modalités. Aucun paiement ne transite par le module. Un échange réciproque exige deux transferts indépendants.

Une demande expire après 48 h. Son acceptation bloque les unités pour 48 h supplémentaires. La disponibilité est calculée à la lecture. Actualiser la page pour voir les changements. Après préparation pour retrait ou expédition, les unités restent bloquées jusqu’à la confirmation du destinataire. Une réception incrémente le stock existant du destinataire ou crée une fiche privée.

## Recette sur environnement isolé

1. Appliquer dans l’ordre les migrations 20261207120000_community_stock.sql et 20261207130000_stock_followup.sql après celles du catalogue. Vérifier la clé de service côté serveur.
2. Connecter deux consultants vérifiés dans deux navigateurs. Vérifier qu’une fiche privée reste invisible et que le prix d’achat ne figure jamais dans les données du réseau.
3. Partager une unité, la réserver, accepter puis annuler. Vérifier que l’unité redevient disponible.
4. Répéter jusqu’à la réception et comparer les exports des deux historiques.

Pour tester les règles SQL en mémoire depuis la racine du dépôt, exécuter les commandes suivantes.

```sh
npm install --no-save --package-lock=false @electric-sql/pglite@0.6.3
node tests/tesami-stock.mjs
```

## Limites du pilote

Les lectures sont bornées par la limite de lignes de Supabase. Prévoir la pagination avant utilisation à grande échelle. Les demandes conservent le contact. Définir la durée de conservation et la procédure de résolution des transferts bloqués avant ouverture publique.

## Suivi des réservations

- Dans Mon stock, localiser une commune française par nom ou code postal et choisir le résultat. Cette action envoie la recherche à geo.api.gouv.fr. Le rayon utilise les centres de communes à vol d’oiseau. Aucune position GPS n’est demandée.
- Le filtre Mon équipe compare les codes de parrainage non vides des adhésions vérifiées. Il ne restreint pas les droits de lecture du reste du réseau.
- Après préparation ou expédition, chaque partie peut signaler un litige. La confirmation reste bloquée jusqu’à la décision d’un administrateur tiers dans /admin/stock. La décision est visible des deux parties. En cas d’annulation, les unités sont libérées chez le propriétaire. En cas de reprise, le destinataire doit encore confirmer.
- Le cron existant traite les notifications via BREVO_TRANSACTIONAL_API_KEY et NEXT_PUBLIC_APP_URL. Tester avec une boîte de recette et des comptes confirmés. Chaque lot réserve au maximum dix envois. En cas d’échec, surveiller tesami_mail, notamment les lignes ayant atteint cinq tentatives. Aucun message automatique à expiration dans cette version.
