<script lang="ts">
  const shadowId = $props.id();
  const stampEdge = `M2 2 h5 l3 3 3 -3 h3 l3 3 3 -3 h2 l3 3 3 -3 h3 l3 3 3 -3 h5
       v5 l-3 3 3 3 v3 l-3 3 3 3 v2 l-3 3 3 3 v3 l-3 3 3 3 v5
       h-5 l-3 -3 -3 3 h-3 l-3 -3 -3 3 h-2 l-3 -3 -3 3 h-3 l-3 -3 -3 3 H2
       v-5 l3 -3 -3 -3 v-3 l3 -3 -3 -3 v-2 l3 -3 -3 -3 v-3 l3 -3 -3 -3 Z`;
</script>

<svg
  xmlns="http://www.w3.org/2000/svg"
  class="logo"
  width="30"
  height="30"
  viewBox="-3 -3 52 52"
  aria-hidden="true"
>
  <title>Hold My Mail</title>
  <defs>
    <filter id={shadowId} x="-20%" y="-20%" width="140%" height="145%">
      <feDropShadow dx="0" dy="1" stdDeviation="1.2" flood-color="#232326" flood-opacity=".15" />
    </filter>
  </defs>
  <path
    fill="#fff"
    stroke="#fff"
    stroke-width="5"
    stroke-linejoin="miter"
    filter={`url(#${shadowId})`}
    d={stampEdge}
  />
  <rect x="6" y="6" width="34" height="34" fill="var(--accent-fill, #ffdf00)" />
  <g fill="var(--on-accent, #141414)">
    <rect x="16" y="15" width="5" height="16" rx="1.25" />
    <rect x="25" y="15" width="5" height="16" rx="1.25" />
  </g>
</svg>
