import { describe, expect, it, vi } from "vitest";
import { defineComponent, h, nextTick, ref } from "vue";

import CardCarousel from "@/components/common/CardCarousel.vue";
import { mountWithPlugins } from "@/test-utils/mount";

/**
 * CardCarousel (T-050 UI lane) — the shared slot-based rail for the homepage
 * projects and events sections.
 *
 * What is verified here (layout metrics cannot exist in happy-dom, so the
 * scroll mechanics are proven through the rail's own state machine):
 * - semantics: a labelled focusable region wrapping a real `ul` list;
 * - one slot child per item, keyed by the caller-supplied stable key;
 * - prev/next are real buttons whose accessible names come from
 *   `carousel.previous|next`, and each end disables its own button;
 * - clicking scrolls the rail, with `smooth` only when the user has not
 *   asked for reduced motion (WCAG 2.3.3).
 */

interface Fixture {
  id: string;
  label: string;
}

const ITEMS: Fixture[] = [
  { id: "a", label: "First" },
  { id: "b", label: "Second" },
  { id: "c", label: "Third" }
];

/**
 * Host stub for the slotted API: each item renders as an `<li>` (exactly how
 * ProjectCard/EventCard arrive in production), so the rail sees li children.
 */
const Host = defineComponent({
  props: {
    items: { type: Array as () => Fixture[], required: true },
    label: { type: String, default: "Featured projects" }
  },
  setup(props) {
    return () =>
      h(
        CardCarousel,
        {
          items: props.items,
          label: props.label,
          "key-of": (item: Fixture) => item.id
        },
        {
          default: ({ item }: { item: unknown }) =>
            h("li", { class: "fixture-card" }, (item as Fixture).label)
        }
      );
  }
});

async function mountCarousel(
  options: {
    items?: Fixture[];
    label?: string;
    reducedMotion?: boolean;
  } = {}
) {
  const {
    items = ITEMS,
    label = "Featured projects",
    reducedMotion = false
  } = options;

  const matchMediaMock = vi.fn((query: string) => ({
    matches: reducedMotion && query.includes("reduced-motion"),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn()
  }));
  vi.stubGlobal("matchMedia", matchMediaMock);

  const wrapper = await mountWithPlugins(Host, {
    props: { items, label }
  });
  await nextTick();
  return wrapper;
}

/** Fakes scroll geometry on the rail element and emits `scroll`. */
async function setRailMetrics(
  wrapper: Awaited<ReturnType<typeof mountCarousel>>,
  metrics: { scrollLeft: number; scrollWidth: number; clientWidth: number }
): Promise<void> {
  const rail = wrapper.get(".card-carousel__rail").element as HTMLElement;
  for (const [property, value] of Object.entries(metrics)) {
    Object.defineProperty(rail, property, {
      configurable: true,
      writable: true,
      value
    });
  }
  rail.dispatchEvent(new Event("scroll"));
  await nextTick();
}

describe("CardCarousel", () => {
  it("renders a labelled focusable region around a real list", async () => {
    const wrapper = await mountCarousel();

    const rail = wrapper.get("[role='region']");
    expect(rail.attributes("aria-label")).toBe("Featured projects");
    expect(rail.attributes("tabindex")).toBe("0");
    expect(rail.element.tagName).toBe("DIV");

    const list = rail.get("ul");
    expect(list.attributes("role")).toBe("list");
    expect(list.findAll("li")).toHaveLength(3);
    expect(list.text()).toContain("First");
    expect(list.text()).toContain("Third");
  });

  it("gives the controls translated names and hides only the text", async () => {
    const wrapper = await mountCarousel();

    const buttons = wrapper.findAll(".card-carousel__control");
    expect(buttons).toHaveLength(2);

    const previous = buttons[0]!;
    const next = buttons[1]!;
    expect(previous.attributes("aria-label")).toBe("Previous item");
    expect(next.attributes("aria-label")).toBe("Next item");
    // The buttons are real <button> elements (Quasar QBtn renders one).
    expect(previous.element.tagName).toBe("BUTTON");
    // Visible text lives in an sr-only span so the icon-only control still
    // has a readable fallback inside the accessible name.
    expect(previous.find(".sr-only").text()).toBe("Previous item");
  });

  it("disables the previous button at the start edge and the next button at the end edge", async () => {
    const wrapper = await mountCarousel();

    // No overflow at all: both ends are reached.
    await setRailMetrics(wrapper, {
      scrollLeft: 0,
      scrollWidth: 1000,
      clientWidth: 1000
    });
    const buttons = wrapper.findAll(".card-carousel__control");
    expect(buttons[0]!.attributes("disabled")).toBeDefined();
    expect(buttons[1]!.attributes("disabled")).toBeDefined();

    // Scrolled to the middle: both directions available.
    await setRailMetrics(wrapper, {
      scrollLeft: 300,
      scrollWidth: 1000,
      clientWidth: 400
    });
    expect(
      wrapper.findAll(".card-carousel__control")[0]!.attributes("disabled")
    ).toBeUndefined();
    expect(
      wrapper.findAll(".card-carousel__control")[1]!.attributes("disabled")
    ).toBeUndefined();

    // Scrolled to the end: only the previous button stays enabled.
    await setRailMetrics(wrapper, {
      scrollLeft: 600,
      scrollWidth: 1000,
      clientWidth: 400
    });
    expect(
      wrapper.findAll(".card-carousel__control")[0]!.attributes("disabled")
    ).toBeUndefined();
    expect(
      wrapper.findAll(".card-carousel__control")[1]!.attributes("disabled")
    ).toBeDefined();
  });

  it("scrolls the rail forward on next and back on previous", async () => {
    const wrapper = await mountCarousel();
    await setRailMetrics(wrapper, {
      scrollLeft: 0,
      scrollWidth: 1000,
      clientWidth: 400
    });

    const rail = wrapper.get(".card-carousel__rail").element as HTMLElement;
    const scrollBy = vi.fn();
    Object.defineProperty(rail, "scrollBy", {
      configurable: true,
      writable: true,
      value: scrollBy
    });

    await wrapper.findAll(".card-carousel__control")[1]!.trigger("click");
    expect(scrollBy).toHaveBeenCalledTimes(1);
    expect(scrollBy.mock.calls[0]![0]).toMatchObject({
      left: expect.any(Number),
      behavior: "smooth"
    });
    expect(scrollBy.mock.calls[0]![0].left).toBeGreaterThan(0);

    scrollBy.mockClear();
    // The mocked scrollBy does not move the real rail, so hand it a
    // mid-scroll geometry before pressing previous.
    await setRailMetrics(wrapper, {
      scrollLeft: 300,
      scrollWidth: 1000,
      clientWidth: 400
    });
    await wrapper.findAll(".card-carousel__control")[0]!.trigger("click");
    expect(scrollBy).toHaveBeenCalledTimes(1);
    expect(scrollBy.mock.calls[0]![0].left).toBeLessThan(0);
  });

  it("jumps without animation when the user prefers reduced motion", async () => {
    const wrapper = await mountCarousel({ reducedMotion: true });
    await setRailMetrics(wrapper, {
      scrollLeft: 0,
      scrollWidth: 1000,
      clientWidth: 400
    });

    const rail = wrapper.get(".card-carousel__rail").element as HTMLElement;
    const scrollBy = vi.fn();
    Object.defineProperty(rail, "scrollBy", {
      configurable: true,
      writable: true,
      value: scrollBy
    });

    await wrapper.findAll(".card-carousel__control")[1]!.trigger("click");
    expect(scrollBy.mock.calls[0]![0].behavior).toBe("auto");
  });

  it("re-measures the end state when the item list changes", async () => {
    const items = ref([...ITEMS]);
    const Wrapper = defineComponent({
      setup: () => () =>
        h(
          CardCarousel,
          {
            items: items.value,
            label: "Upcoming events",
            "key-of": (i: Fixture) => i.id
          },
          {
            default: ({ item }: { item: unknown }) =>
              h("li", { class: "fixture-card" }, (item as Fixture).label)
          }
        )
    });
    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => ({
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn()
      }))
    );
    const wrapper = await mountWithPlugins(Wrapper);
    await nextTick();

    // Single-item rails fit: the next button must not stay enabled.
    await setRailMetrics(wrapper, {
      scrollLeft: 0,
      scrollWidth: 1000,
      clientWidth: 400
    });
    items.value = [ITEMS[0]!];
    await setRailMetrics(wrapper, {
      scrollLeft: 0,
      scrollWidth: 400,
      clientWidth: 400
    });

    const nextButton = wrapper.findAll(".card-carousel__control")[1]!;
    expect(nextButton.attributes("disabled")).toBeDefined();
  });
});
