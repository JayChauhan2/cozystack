import { useK8sList, type K8sCondition, type K8sResource } from "@cozystack/k8s-client"
import type { ApplicationDefinition, ApplicationInstance } from "@cozystack/types"
import { appInstanceLabel } from "../../lib/labels.ts"
import type { ListenerSetResource, RouteResource } from "./route-state.ts"

export interface ApplicationRoute {
  kind: "HTTPRoute" | "TLSRoute" | "TCPRoute"
  route: RouteResource
}

interface AttachmentSpec {
  endpoint?: { serviceName?: string; portClaimRef?: { name: string } }
}

interface AttachmentStatus {
  url?: string
  addresses?: string[]
  conditions?: K8sCondition[]
}

export type EndpointAttachment = K8sResource<AttachmentSpec, AttachmentStatus>

/**
 * What publishes an application besides Services and Ingresses: its Gateway API
 * routes and its EndpointAttachments. The tab and its presence probe both read
 * through here, so they share one watch per list.
 */
export function useApplicationRoutes(
  ad: ApplicationDefinition | undefined,
  instance: ApplicationInstance | undefined,
) {
  const namespace = instance?.metadata.namespace ?? ""
  const labelSelector = ad && instance ? appInstanceLabel(ad, instance) : ""
  const opts = { labelSelector, enabled: !!namespace && !!labelSelector }
  const gateway = { apiGroup: "gateway.networking.k8s.io", apiVersion: "v1", namespace }

  const http = useK8sList<RouteResource>({ ...gateway, plural: "httproutes" }, opts)
  const tls = useK8sList<RouteResource>({ ...gateway, plural: "tlsroutes" }, opts)
  const tcp = useK8sList<RouteResource>({ ...gateway, plural: "tcproutes" }, opts)
  const attachments = useK8sList<EndpointAttachment>(
    { apiGroup: "local.sdn.cozystack.io", apiVersion: "v1alpha1", plural: "endpointattachments", namespace },
    opts,
  )

  // Not narrowed to the application: a ListenerSet written before the lineage
  // webhook covered the kind carries no labels.
  const hasListenerSetParent = [http, tls, tcp].some((q) =>
    q.data?.items.some((route) => route.spec?.parentRefs?.some((ref) => ref.kind === "ListenerSet")),
  )
  const listenerSets = useK8sList<ListenerSetResource>(
    { ...gateway, plural: "listenersets" },
    { enabled: opts.enabled && hasListenerSetParent },
  )

  const routes: ApplicationRoute[] = [
    ...(http.data?.items ?? []).map((route) => ({ kind: "HTTPRoute" as const, route })),
    ...(tls.data?.items ?? []).map((route) => ({ kind: "TLSRoute" as const, route })),
    ...(tcp.data?.items ?? []).map((route) => ({ kind: "TCPRoute" as const, route })),
  ]

  return {
    routes,
    listenerSets: { items: listenerSets.data?.items, unreadable: listenerSets.isError },
    attachments: attachments.data?.items ?? [],
    isLoading: http.isLoading || tls.isLoading || tcp.isLoading || attachments.isLoading,
  }
}
