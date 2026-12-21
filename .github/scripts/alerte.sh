#!/usr/bin/env bash
# Alerte par ticket GitHub (le ticket mentionne la propriétaire du dépôt => e-mail garanti).
# Usage : alerte.sh echec "Collecte"   -> ouvre un ticket, ou commente celui déjà ouvert
#         alerte.sh retour "Collecte"  -> ferme le ticket ouvert quand tout remarche
# Variables attendues : GH_TOKEN, GH_REPO, PROPRIETAIRE, LIEN_RUN
set -euo pipefail
action="$1"; quoi="$2"
titre="$quoi en échec"
quand="$(TZ=Europe/Paris date +'%d/%m à %H:%M')"
ouvert="$(gh issue list --state open --search "in:title \"$titre\"" --json number,title \
  --jq "map(select(.title | startswith(\"$titre\"))) | .[0].number // empty")"

if [ "$action" = "echec" ]; then
  message="@$PROPRIETAIRE $quoi en échec le $quand. Le site garde les données précédentes. Détail : $LIEN_RUN"
  if [ -n "$ouvert" ]; then
    gh issue comment "$ouvert" --body "$message"
  else
    gh issue create --title "$titre (depuis le $quand)" --body "$message"
  fi
elif [ "$action" = "retour" ] && [ -n "$ouvert" ]; then
  gh issue close "$ouvert" --comment "$quoi rétablie le $quand : $LIEN_RUN"
fi
