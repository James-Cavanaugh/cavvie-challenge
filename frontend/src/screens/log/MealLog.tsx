import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { BookOpen, Bookmark, Plus, Search, X } from "lucide-react";
import type { FoodItem, MealType, Post, SavedMeal } from "../../data/types";
import { COMMON_FOODS, FOOD_CATEGORIES } from "../../data/library";
import { useStore } from "../../state/store";
import { useApi, useFoodDays } from "../../state/queries";
import { api, errorMessage } from "../../lib/api";
import { EditGate } from "../../components/EditGate";
import { useDraft } from "../../state/useDraft";
import { useToast } from "../../components/Toast";
import { Sheet } from "../../components/Sheet";
import { SlidingInput } from "../../components/SlidingInput";
import { CaptionField, FlowSection, FlowShell, PhotoPicker, WhenPicker } from "../../components/Flow";
import { Button, Chip, ChipRow, Field, IconButton, Segmented, Toggle } from "../../components/ui";
import { MacroBars, MacroFields, macroLine, sumMacros, withMacros } from "../../components/Macros";
import { find, findFoods, namedDoc } from "../../lib/search";
import { cx, fmt, mealTypeForHour, startOfDay, uid } from "../../lib/util";
import s from "./Log.module.css";

interface MealDraft {
  mealType: MealType;
  items: FoodItem[];
  photo: string | null;
  caption: string;
  when: number | null;
  saveToLibrary: boolean;
  libraryName: string;
}

const FOOD_PAGE = 40;
const MEAL_LABEL: Record<MealType, string> = { breakfast: "Breakfast", lunch: "Lunch", dinner: "Dinner", snack: "Snack" };

export default function MealLog() {
  return <EditGate kind="meal">{(post) => <MealFlow edit={post} />}</EditGate>;
}

function MealFlow({ edit }: { edit: Post | null }) {
  const { state, me, addPost, updatePost, saveMeal } = useStore();
  const macros = me.nutrition.macros;
  const editData = edit?.data.type === "meal" ? edit.data : null;
  const [busy, setBusy] = useState(false);
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [library, setLibrary] = useState(false);
  const [typing, setTyping] = useState<string | null>(null); // the food whose name is being typed
  const recent = useApi<{ items: FoodItem[] }>("/foods/recent");
  const foodDays = useFoodDays();
  const preset = state.savedMeals.find((m) => m.id === params.get("saved"));

  const draft = useDraft<MealDraft>(
    "meal",
    () =>
      editData && edit
        ? {
            mealType: editData.mealType,
            items: editData.items.map((i) => ({ ...i, id: i.id || uid("f") })),
            photo: edit.photo ?? null,
            caption: edit.caption ?? "",
            when: edit.createdAt,
            saveToLibrary: false,
            libraryName: "",
          }
        : {
            mealType: mealTypeForHour(new Date().getHours() + new Date().getMinutes() / 60),
            items: preset ? preset.items.map((i) => ({ ...i, id: uid("f") })) : [],
            photo: null,
            caption: "",
            when: null,
            saveToLibrary: false,
            libraryName: "",
          },
    !edit,
  );
  const d = draft.value;
  const set = (patch: Partial<MealDraft>) => draft.update((prev) => ({ ...prev, ...patch }));
  const total = d.items.reduce((n, i) => n + (i.calories || 0), 0);
  const valid = d.items.filter((i) => i.name.trim());

  const updateItem = (id: string, patch: Partial<FoodItem>) => set({ items: d.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) });
  const known = useMemo(() => {
    const mine = recent.data?.items ?? [];
    const names = new Set(mine.map((f) => f.name.toLowerCase()));
    return [...mine, ...COMMON_FOODS.filter((f) => !names.has(f.name.toLowerCase()))];
    // The library refills when libraryVersion moves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recent.data, state.libraryVersion]);
  const suggest = (item: FoodItem) => {
    if (typing !== item.id || item.name.trim().length < 2) return [];
    const { items, closest } = findFoods(known, item.name);
    return closest ? [] : items.slice(0, 4);
  };
  // What the day looks like with this meal in it.
  const today = foodDays.data?.days.at(-1);
  const showDay = macros && me.fuel.macros && today && !edit && (d.when === null || d.when >= startOfDay(Date.now()));
  const addItems = (items: FoodItem[]) => set({ items: [...d.items, ...items.map((i) => ({ ...i, id: uid("f") }))] });

  const post = async () => {
    const items = valid.map((i) => ({ ...i, name: i.name.trim() }));
    // Library foods know their macros. They only go on the post for people who track them.
    const posted = macros || edit ? items : items.map((i) => ({ ...i, protein: null, carbs: null, fat: null }));
    const payload = {
      kind: "meal" as const,
      title: MEAL_LABEL[d.mealType],
      caption: d.caption.trim(),
      photo: d.photo,
      createdAt: d.when ?? undefined,
      data: { type: "meal" as const, mealType: d.mealType, items: posted },
    };
    setBusy(true);
    try {
      if (edit) {
        await updatePost(edit.id, payload);
        toast("Meal updated");
        navigate(`/post/${edit.id}`, { replace: true });
        return;
      }
      if (d.saveToLibrary && items.length) {
        await saveMeal({ name: d.libraryName.trim() || `${MEAL_LABEL[d.mealType]} favorite`, items, shared: true }).catch((err) => toast(errorMessage(err)));
      }
      const created = await addPost(payload);
      draft.finish();
      toast(d.saveToLibrary ? "Meal posted and saved to your library" : "Meal posted to the feed");
      navigate("/", { state: { fresh: created.id } });
    } catch (err) {
      toast(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <FlowShell
      kind="meal"
      title={edit ? "Edit meal" : "Log a meal"}
      restoredAt={draft.restoredAt}
      onDiscard={edit ? undefined : draft.discard}
      onDismissRestored={draft.dismissRestored}
      actionNote={
        valid.length ? (
          <span>
            <strong className="num">{fmt(total)}</strong> cal · {valid.length} {valid.length === 1 ? "item" : "items"}
          </span>
        ) : (
          "Add at least one food."
        )
      }
      action={
        <Button variant="primary" size="lg" disabled={valid.length === 0 || busy} onClick={post}>
          {busy ? "Saving…" : edit ? "Save changes" : "Post meal"}
        </Button>
      }
    >
      <Segmented<MealType>
        label="Which meal"
        value={d.mealType}
        onChange={(mealType) => set({ mealType })}
        options={(Object.keys(MEAL_LABEL) as MealType[]).map((m) => ({ value: m, label: MEAL_LABEL[m] }))}
      />

      <PhotoPicker value={d.photo} onChange={(photo) => set({ photo })} prompt="Snap your plate" />

      <FlowSection
        title="What you ate"
        aside={
          <Button size="sm" icon={BookOpen} onClick={() => setLibrary(true)}>
            Food library
          </Button>
        }
      >
        {d.items.length === 0 ? (
          <p className={s.hintBox}>Add foods one at a time, or grab a saved meal from your library.</p>
        ) : (
          <ul className={s.foods}>
            {d.items.map((item, idx) => (
              <li
                key={item.id}
                className={s.food}
                onBlur={(e) => {
                  // Moving on to the calories or macros means the name is settled.
                  if (!(e.relatedTarget as Element | null)?.closest("[data-suggest]")) setTyping((t) => (t === item.id ? null : t));
                }}
              >
                <div className={s.foodRow}>
                  <SlidingInput
                    wrapClassName={s.foodNameWrap}
                    className={s.foodName}
                    value={item.name}
                    placeholder="Food name…"
                    aria-label={`Food ${idx + 1} name`}
                    autoComplete="off"
                    autoFocus={!item.name && idx === d.items.length - 1}
                    onChange={(e) => {
                      setTyping(item.id);
                      updateItem(item.id, { name: e.target.value });
                    }}
                    onKeyDown={(e) => {
                      if (e.key !== "Escape" || typing !== item.id) return;
                      e.stopPropagation();
                      setTyping(null);
                    }}
                  />
                  <label className={s.foodCal}>
                    <input
                      className="num"
                      inputMode="numeric"
                      value={item.calories || ""}
                      placeholder="0"
                      aria-label={`${item.name || `Food ${idx + 1}`} calories`}
                      onChange={(e) => updateItem(item.id, { calories: parseInt(e.target.value.replace(/\D/g, ""), 10) || 0 })}
                    />
                    <span aria-hidden>cal</span>
                  </label>
                  <IconButton icon={X} label={`Remove ${item.name || "food"}`} size={18} onClick={() => set({ items: d.items.filter((i) => i.id !== item.id) })} />
                </div>
                {suggest(item).length > 0 && (
                  <ul className={s.suggest} data-suggest aria-label="Matching foods">
                    {suggest(item).map((f) => (
                      <li key={f.id}>
                        <button
                          type="button"
                          onClick={() => {
                            updateItem(item.id, { name: f.name, calories: f.calories, protein: f.protein, carbs: f.carbs, fat: f.fat, amount: f.amount });
                            setTyping(null);
                          }}
                        >
                          <span className={s.libText}>
                            <span className={s.libName}>{f.name}</span>
                            {f.amount && <span className={s.libMeta}>{f.amount}</span>}
                          </span>
                          <span className={cx(s.libCal, "num")}>{fmt(f.calories)} cal</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {macros && <MacroFields value={item} name={item.name || `Food ${idx + 1}`} onChange={(patch) => set({ items: d.items.map((i) => (i.id === item.id ? withMacros(i, patch) : i)) })} />}
              </li>
            ))}
          </ul>
        )}
        <Button icon={Plus} block onClick={() => addItems([{ id: "", name: "", calories: 0 }])}>
          Add food
        </Button>
        {macros && macroLine(valid) && <p className={s.mealMacros}>This meal: {macroLine(valid)}</p>}
      </FlowSection>

      {showDay && (
        <FlowSection title="Your day with this meal">
          <MacroBars eaten={sumMacros([today, ...valid])} target={me.fuel.macros!} />
        </FlowSection>
      )}

      {!edit && (
      <FlowSection>
        <Toggle
          icon={Bookmark}
          checked={d.saveToLibrary}
          onChange={(saveToLibrary) => set({ saveToLibrary })}
          label="Save to my food library"
          description="Log this exact meal again in one tap."
        />
        {d.saveToLibrary && <Field label="Name it" value={d.libraryName} onChange={(e) => set({ libraryName: e.target.value })} placeholder="e.g. Chicken, rice & broccoli" maxLength={80} />}
      </FlowSection>
      )}

      <FlowSection title="When">
        <WhenPicker value={d.when} onChange={(when) => set({ when })} />
      </FlowSection>
      <CaptionField value={d.caption} onChange={(caption) => set({ caption })} placeholder="Recipe? Thoughts? Type @ to mention someone…" />

      <FoodLibrary open={library} onClose={() => setLibrary(false)} onAdd={(items, label) => { addItems(items); toast(`Added ${label}`); }} />
    </FlowShell>
  );
}

const savedMealDoc = (meal: SavedMeal) => ({ ...namedDoc(meal), extra: meal.items.map((i) => i.name).join(" ") });

function FoodMeta({ food, macros }: { food: FoodItem; macros: boolean }) {
  const text = [food.amount, macros && macroLine([food])].filter(Boolean).join(" · ");
  return text ? <span className={s.libMeta}>{text}</span> : null;
}

function FoodLibrary({ open, onClose, onAdd }: { open: boolean; onClose: () => void; onAdd: (items: FoodItem[], label: string) => void }) {
  const { state, me } = useStore();
  const [q, setQ] = useState("");
  const [shelf, setShelf] = useState("all");
  const [limit, setLimit] = useState(FOOD_PAGE);
  const recent = useApi<{ items: FoodItem[] }>(open ? "/foods/recent" : null);
  const browsing = shelf === "all";
  const { macros } = me.nutrition;
  // A saved meal is also found by what's in it.
  const foundMeals = find(state.savedMeals, q, savedMealDoc);
  const foundRecent = findFoods(recent.data?.items ?? [], q);
  const foundFoods = findFoods(browsing ? COMMON_FOODS : COMMON_FOODS.filter((f) => f.category === shelf), q);
  const sure = <T,>(found: { items: T[]; closest: boolean }) => (browsing && !found.closest ? found.items : []);
  const meals = sure(foundMeals);
  const recentFoods = sure(foundRecent);
  const recentNames = new Set(recentFoods.map((f) => f.name.toLowerCase()));
  // Near misses only when there is nothing better anywhere.
  const closest = foundFoods.closest && meals.length === 0 && recentFoods.length === 0;
  const foods = foundFoods.closest && !closest ? [] : foundFoods.items.filter((f) => !recentNames.has(f.name.toLowerCase()));
  const shownFoods = foods.slice(0, limit);
  const shelves = FOOD_CATEGORIES.filter((c) => COMMON_FOODS.some((f) => f.category === c.id));

  return (
    <Sheet open={open} onClose={onClose} title="Food library" size="tall">
      <div className={s.library}>
        <div className={s.searchWrap}>
          <Search size={18} aria-hidden />
          <input
            type="search"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setLimit(FOOD_PAGE);
            }}
            placeholder={`Search meals and ${COMMON_FOODS.length} foods…`}
            aria-label="Search food library"
          />
        </div>
        {shelves.length > 0 && (
          <ChipRow label="Food shelves">
            {[{ id: "all", label: "Everything" }, ...shelves].map((c) => (
              <Chip
                key={c.id}
                selected={shelf === c.id}
                onClick={() => {
                  setShelf(c.id);
                  setLimit(FOOD_PAGE);
                }}
              >
                {c.label}
              </Chip>
            ))}
          </ChipRow>
        )}
        {meals.length > 0 && (
          <section aria-labelledby="lib-meals" className={s.libSection}>
            <h3 id="lib-meals" className={s.libHeading}>
              Saved meals
            </h3>
            <ul className={s.libList}>
              {meals.map((m) => (
                <li key={m.id}>
                  <button
                    type="button"
                    className={s.libRow}
                    onClick={() => {
                      onAdd(m.items, m.name);
                      api.post(`/meals/${m.id}/used`).catch(() => undefined);
                      onClose();
                    }}
                  >
                    <span className={s.libText}>
                      <span className={s.libName}>
                        {m.name}
                        {m.userId && m.userId !== me.id && <span className={s.libMeta}> · from {state.users.find((u) => u.id === m.userId)?.name.split(" ")[0] ?? "the group"}</span>}
                      </span>
                      <span className={s.libMeta}>{m.items.map((i) => i.name).join(", ")}</span>
                    </span>
                    <span className={`${s.libCal} num`}>{fmt(m.items.reduce((n, i) => n + i.calories, 0))} cal</span>
                    <Plus size={18} aria-hidden className={s.libPlus} />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        {recentFoods.length > 0 && (
          <section aria-labelledby="lib-recent" className={s.libSection}>
            <h3 id="lib-recent" className={s.libHeading}>
              You eat these often
            </h3>
            <ul className={s.libList}>
              {recentFoods.map((f) => (
                <li key={f.id}>
                  <button type="button" className={s.libRow} onClick={() => onAdd([f], f.name)}>
                    <span className={s.libText}>
                      <span className={s.libName}>{f.name}</span>
                      <FoodMeta food={f} macros={macros} />
                    </span>
                    <span className={`${s.libCal} num`}>{fmt(f.calories)} cal</span>
                    <Plus size={18} aria-hidden className={s.libPlus} />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        <section aria-labelledby="lib-foods" className={s.libSection}>
          <h3 id="lib-foods" className={s.libHeading}>
            {closest ? `Nothing called “${q.trim()}”. Closest names` : browsing ? "Common foods" : (shelves.find((c) => c.id === shelf)?.label ?? "Foods")}
          </h3>
          <ul className={s.libList}>
            {shownFoods.map((f) => (
              <li key={f.id}>
                <button type="button" className={s.libRow} onClick={() => onAdd([f], f.name)}>
                  <span className={s.libText}>
                    <span className={s.libName}>{f.name}</span>
                    <FoodMeta food={f} macros={macros} />
                  </span>
                  <span className={`${s.libCal} num`}>{fmt(f.calories)} cal</span>
                  <Plus size={18} aria-hidden className={s.libPlus} />
                </button>
              </li>
            ))}
          </ul>
          {foods.length > shownFoods.length && (
            <Button variant="ghost" block onClick={() => setLimit((l) => l + FOOD_PAGE * 2)}>
              Show more ({foods.length - shownFoods.length} left)
            </Button>
          )}
          {foods.length === 0 && meals.length === 0 && recentFoods.length === 0 && <p className={s.hintBox}>Nothing matches “{q}”. Close this and type it in as a new food.</p>}
        </section>
      </div>
    </Sheet>
  );
}
