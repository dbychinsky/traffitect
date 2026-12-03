/**
 * Reports whether asymmetric road construction and import are exposed.
 *
 * The tools are available in development builds for manual acceptance only.
 * Public production builds keep them hidden until the infrastructure
 * compatibility checkpoint (markings, signs and signals) is complete.
 */
export function isAsymmetricRoadToolsEnabled(): boolean {
    return import.meta.env.DEV;
}
