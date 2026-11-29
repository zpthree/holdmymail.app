<script lang="ts">
  const stampEdge = `M2 2 h5 l3 3 3 -3 h3 l3 3 3 -3 h2 l3 3 3 -3 h3 l3 3 3 -3 h5
       v6 l-3 3 3 3 v3 l-3 3 3 3 v3 l-3 3 3 3 v6
       h-5 l-3 -3 -3 3 h-3 l-3 -3 -3 3 h-2 l-3 -3 -3 3 h-3 l-3 -3 -3 3 H2
       v-6 l3 -3 -3 -3 v-3 l3 -3 -3 -3 v-3 l3 -3 -3 -3 Z`;
</script>

<svg
  xmlns="http://www.w3.org/2000/svg"
  class="logo"
  width="34"
  height="30"
  viewBox="-3 -3 52 46"
  aria-hidden="true"
>
  <title>Hold My Mail</title>
  <path d={stampEdge} fill="none" stroke="#000" stroke-width="8" stroke-linejoin="miter" />
  <path
    fill="var(--accent-fill, #ffdf00)"
    stroke="#fff"
    stroke-width="5"
    stroke-linejoin="miter"
    d={stampEdge}
  />
  <g fill="var(--on-accent, #141414)">
    <rect x="16" y="12" width="5" height="16" rx="1.25" />
    <rect x="25" y="12" width="5" height="16" rx="1.25" />
  </g>
</svg>
