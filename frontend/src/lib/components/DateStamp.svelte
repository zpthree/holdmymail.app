<script module lang="ts">
  const FORMATTER_CACHE_LIMIT = 64;
  const formatterCache = new Map<
    string,
    { month: Intl.DateTimeFormat; day: Intl.DateTimeFormat }
  >();

  function getFormatters(locale?: string, timeZone?: string) {
    const key = `${locale ?? ""}\0${timeZone ?? ""}`;
    let entry = formatterCache.get(key);
    if (!entry) {
      if (formatterCache.size >= FORMATTER_CACHE_LIMIT) {
        const oldest = formatterCache.keys().next().value;
        if (oldest !== undefined) formatterCache.delete(oldest);
      }
      entry = {
        month: new Intl.DateTimeFormat(locale, { month: "short", timeZone }),
        day: new Intl.DateTimeFormat(locale, { day: "numeric", timeZone }),
      };
      formatterCache.set(key, entry);
    }
    return entry;
  }
</script>

<script lang="ts">
  import { contrastInk } from "$lib/contrastInk";
  import { resolveStampColor, type StampColor } from "$lib/stampColors";

  export interface DateStampProps {
    /** Date value to format and display (Date, epoch ms, or ISO string). */
    date?: Date | number | string;
    /** Explicit month label (overrides formatted month from `date`). */
    month?: string;
    /** Explicit day label (overrides formatted day from `date`). */
    day?: string | number;
    /** Named stamp color preset or any valid CSS color value. */
    color?: StampColor | (string & {});
    /** Optional text/ink color override. Auto-computed for hex colors when omitted. */
    ink?: string;
    /** Size preset for the stamp. */
    size?: "sm" | "md" | "lg";
    /** IANA time zone used when formatting `date`. */
    timeZone?: string;
    /** Optional locale used when formatting `date`. */
    locale?: string;
    /** Optional accessible label override. */
    ariaLabel?: string;
    /** Additional CSS class(es) for the root `<time>` element. */
    class?: string;
  }

  let {
    date,
    month,
    day,
    color = "forest",
    ink,
    size = "md",
    timeZone,
    locale,
    ariaLabel,
    class: className = "",
  }: DateStampProps = $props();

  // Exact symmetric square perforated postage-stamp outline on a 64 x 64 grid:
  // 8 semicircular notches (r = 2.2, d = 4.4) along every side,
  // separated by 3.2-unit flat teeth and 3.2-unit solid corners.
  const STAMP_OUTLINE_PATH = [
    "M0 0 h3.2",
    ...Array.from({ length: 8 }, () => "a2.2 2.2 0 0 0 4.4 0 h3.2"),
    "v3.2",
    ...Array.from({ length: 8 }, () => "a2.2 2.2 0 0 0 0 4.4 v3.2"),
    "h-3.2",
    ...Array.from({ length: 8 }, () => "a2.2 2.2 0 0 0 -4.4 0 h-3.2"),
    "v-3.2",
    ...Array.from({ length: 8 }, () => "a2.2 2.2 0 0 0 0 -4.4 v-3.2"),
    "Z",
  ].join(" ");

  let parsedDate = $derived.by(() => {
    if (date === undefined) return null;
    const d = date instanceof Date ? date : new Date(date);
    return Number.isNaN(d.getTime()) ? null : d;
  });

  let isoDate = $derived(parsedDate ? parsedDate.toISOString() : undefined);

  let formatters = $derived(getFormatters(locale, timeZone));

  let displayMonth = $derived(
    month ?? (parsedDate ? formatters.month.format(parsedDate) : ""),
  );
  let displayDay = $derived(
    day !== undefined
      ? String(day)
      : parsedDate
        ? formatters.day.format(parsedDate)
        : "",
  );

  let resolvedFill = $derived(resolveStampColor(color));
  let resolvedInk = $derived(ink ?? contrastInk(resolvedFill));
</script>

<time
  class="date-stamp size-{size} {className}"
  class:auto-ink={!ink}
  datetime={isoDate}
  aria-label={ariaLabel}
  style:--stamp-fill={resolvedFill}
  style:--stamp-ink={resolvedInk}
>
  <svg
    class="stamp-svg"
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <!-- Perforated cotton/ivory paper stock -->
    <path class="stamp-paper" d={STAMP_OUTLINE_PATH} />

    <!-- Printed colored stamp field -->
    <rect
      class="stamp-field"
      x="5.4"
      y="5.4"
      width="53.2"
      height="53.2"
      rx="0.8"
    />

    <!-- Delicate engraved inner hairline border -->
    <rect
      class="stamp-inner-border"
      x="7.8"
      y="7.8"
      width="48.4"
      height="48.4"
      rx="0.5"
    />
  </svg>

  <span class="stamp-content">
    {#if displayMonth}
      <span class="stamp-month">{displayMonth}</span>
    {/if}
    {#if displayDay}
      <strong class="stamp-day">{displayDay}</strong>
    {/if}
  </span>
</time>

<style>
  .date-stamp {
    position: relative;
    display: inline-grid;
    place-items: center;
    flex-shrink: 0;
    width: var(--stamp-width, 3rem);
    aspect-ratio: 1;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    line-height: 1;
    color: var(--stamp-ink, #fff);
    user-select: none;
  }

  @supports (color: contrast-color(white)) {
    .date-stamp.auto-ink {
      --stamp-ink: contrast-color(var(--stamp-fill, #365d38));
    }
  }

  .date-stamp.size-sm {
    --stamp-width: 2.45rem;
    --stamp-month-size: 0.44rem;
    --stamp-day-size: 0.78rem;
  }

  .date-stamp.size-md {
    --stamp-width: 3rem;
    --stamp-month-size: 0.48rem;
    --stamp-day-size: 0.95rem;
  }

  .date-stamp.size-lg {
    --stamp-width: 3.85rem;
    --stamp-month-size: 0.58rem;
    --stamp-day-size: 1.2rem;
  }

  .stamp-svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    overflow: visible;
    pointer-events: none;
  }

  .stamp-paper {
    fill: light-dark(#fffdf7, #f4eee1);
    stroke: light-dark(rgba(52, 38, 22, 0.16), rgba(0, 0, 0, 0.25));
    stroke-width: 0.55;
  }

  .stamp-field {
    fill: var(--stamp-fill, #365d38);
  }

  .stamp-inner-border {
    fill: none;
    stroke: var(--stamp-ink, #fff);
    stroke-opacity: 0.34;
    stroke-width: 0.9;
  }

  .stamp-content {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.1em;
    padding: 10%;
    text-align: center;
  }

  .stamp-month {
    font-size: var(--stamp-month-size, 0.48rem);
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    opacity: 0.9;
  }

  .stamp-day {
    font-size: var(--stamp-day-size, 0.95rem);
    font-weight: 700;
    line-height: 0.95;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
</style>
