{{/*
  "true" or "false": whether the server answers TLS. An unset tls.enabled
  follows external. dig on a defaulted dict, because `tls: null` drops the
  key and leaves .Values.tls nil.
*/}}
{{- define "clickhouse.tls.enabled" -}}
{{- $enabled := dig "enabled" nil (.Values.tls | default dict) -}}
{{- if kindIs "invalid" $enabled -}}
{{- .Values.external | default false -}}
{{- else -}}
{{- $enabled -}}
{{- end -}}
{{- end -}}

{{/*
  The external Service publishes the TLS ports only, so without TLS it would
  have nothing to answer with.
*/}}
{{- define "clickhouse.tls.guard" -}}
{{- if and .Values.external (ne (include "clickhouse.tls.enabled" .) "true") -}}
{{- fail "external: true requires TLS: only the TLS ports are published outside the cluster. Leave tls.enabled unset or set it to true, or set external: false." -}}
{{- end -}}
{{- end -}}

{{- define "clickhouse.tls.volume" -}}
- name: server-tls
  secret:
    secretName: {{ .Release.Name }}.tls
    items:
      - key: tls.crt
        path: tls.crt
      - key: tls.key
        path: tls.key
{{- end -}}

{{/*
  Networks the platform's backup account may log in from. The sidecar shares
  the pod with the server; only the legacy CronJob connects from another pod.
  An external release drops the public ranges, since the external Service
  keeps client addresses and would otherwise offer this login to all of them.
  Clients the load balancer SNATs, or that sit in a private external network,
  still pass the CronJob list; the account's password is what stops them.
*/}}
{{- define "clickhouse.backupNetworks" -}}
{{- if not .Values.external -}}
["::/0"]
{{- else if and .Values.backup.enabled .Values.backup.schedule (not .Values.backup.useSystemBucket) -}}
["127.0.0.1", "::1", "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "100.64.0.0/10", "fc00::/7"]
{{- else -}}
["127.0.0.1", "::1"]
{{- end -}}
{{- end -}}
