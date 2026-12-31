import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { Apple, Dumbbell, PersonStanding, Repeat, Search as SearchIcon, SearchX, Utensils, X } from "lucide-react";
import type { Exercise, Post, Stretch } from "../data/types";
import { COMMON_FOODS, EQUIPMENT, EXERCISES, MUSCLES, STRETCHES } from "../data/library";
import { MadeBy } from "../components/MadeBy";
import { find, findExercises, findFoods, findStretches, matchedAlias, namedDoc, personDoc } from "../lib/search";
import { LibraryInfoSheet } from "../components/LibraryInfo";
import { useStore } from "../state/store";
import { useApi } from "../state/queries";
import { TopBar } from "../components/AppShell";
import { PostCard } from "../components/PostCard";
import { Avatar, Chip, ChipRow, EmptyState, IconButton } from "../components/ui";
import { cx, fmt } from "../lib/util";
import s from "./Search.module.css";

interface Results {
  q: string;
  posts: Post[];
}

type Scope = "all" | "posts" | "people" | "library";

export default function Search() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { state, userById } = useStore();
  const [text, setText] = useState(params.get("q") ?? "");
  const [scope, setScope] = useState<Scope>("all");
  const [info, setInfo] = useState<{ kind: "exercise" | "stretch"; item: Exercise | Stretch } | null>(null);
  const q = params.get("q")?.trim() ?? "";
  const inputRef = useRef<HTMLInputElement>(null);

  // Type, pause, search: the URL keeps the query so Back returns to the results.
  useEffect(() => {
    const t = window.setTimeout(() => {
      const next = text.trim();
      if (next !== q) setParams(next ? { q: next } : {}, { replace: true });
    }, 250);
    return () => window.clearTimeout(t);
  }, [text, q, setParams]);

  // The library, people and saved things are all here already, so they're matched here: other names
  // and typos work, and the closest names stand in when nothing fits.
  const lib = useMemo(() => {
    const active = <T extends { archived?: boolean }>(rows: T[]) => rows.filter((r) => !r.archived);
    const found = {
      people: find(state.users.filter((u) => u.active), q, personDoc),
      routines: find(state.routines, q, namedDoc),
      meals: find(state.savedMeals, q, namedDoc),
      exercises: findExercises(active(EXERCISES), q),
      stretches: findStretches(active(STRETCHES), q),
      foods: findFoods(COMMON_FOODS, q),
    };
    const sure = Object.values(found).some((f) => f.items.length > 0 && !f.closest);
    const pick = <T,>(f: { items: T[]; closest: boolean }, n: number) => (f.closest && sure ? [] : f.items.slice(0, sure ? n : 4));
    return {
      people: pick(found.people, 8), routines: pick(found.routines, 6), meals: pick(found.meals, 6),
      exercises: pick(found.exercises, 12), stretches: pick(found.stretches, 8), foods: pick(found.foods, 8),
      closest: !sure,
      // Posts are searched on the server. Tell it the names this turned up, for "rdl" or a typo.
      also: sure ? [...pick(found.exercises, 3), ...pick(found.stretches, 1)].map((x) => x.name).filter((n) => !n.toLowerCase().includes(q.toLowerCase())).slice(0, 3) : [],
    };
    // The library refills when libraryVersion moves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, state.users, state.routines, state.savedMeals, state.libraryVersion]);
  const { data, loading, error } = useApi<Results>(q.length >= 2 ? `/search?${new URLSearchParams([["q", q], ...lib.also.map((a) => ["also", a])])}` : null);
  const posts = data?.q === q.toLowerCase() ? data.posts : undefined;
  const library = lib.exercises.length + lib.stretches.length + lib.foods.length + lib.routines.length + lib.meals.length;
  const total = library + lib.people.length + (posts?.length ?? 0);
  const show = (k: Scope) => scope === "all" || scope === k;

  return (
    <>
      <TopBar title="Search" back />
      <div className={cx("page", s.page)}>
        <form
          role="search"
          className={s.bar}
          onSubmit={(e) => {
            e.preventDefault();
            setParams(text.trim() ? { q: text.trim() } : {}, { replace: true });
          }}
        >
          <SearchIcon size={20} aria-hidden className={s.barIcon} />
          <input
            ref={inputRef}
            type="search"
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Posts, people, exercises, stretches, foods…"
            aria-label="Search Cavvie Challenge"
            maxLength={80}
            enterKeyHint="search"
            spellCheck={false}
          />
          {text && (
            <IconButton
              icon={X}
              label="Clear search"
              size={18}
              onClick={() => {
                setText("");
                inputRef.current?.focus();
              }}
            />
          )}
        </form>

        {q.length >= 2 && (
          <ChipRow label="Filter results">
            {(["all", "posts", "people", "library"] as const).map((k) => (
              <Chip key={k} selected={scope === k} onClick={() => setScope(k)}>
                {k === "all" ? "Everything" : k === "posts" ? "Posts" : k === "people" ? "People" : "Library"}
              </Chip>
            ))}
          </ChipRow>
        )}

        <div aria-live="polite" className={s.results}>
          {q.length < 2 ? (
            <p className={s.hint}>Search captions, workout and meal names, the exercise, stretch and food library, and people. Try “deadlift”, “pigeon”, “oatmeal” or a name.</p>
          ) : error ? (
            <p className={s.hint}>{error}</p>
          ) : total === 0 && !posts ? (
            <p className={s.hint}>{loading ? "Searching…" : ""}</p>
          ) : total === 0 ? (
            <EmptyState icon={SearchX} title={`Nothing for “${q}”`}>
              Check the spelling, or try a shorter word.
            </EmptyState>
          ) : (
            <>
              {lib.closest && lib.people.length + library > 0 && scope !== "posts" && <p className={s.hint}>Nothing called “{q}”. These are the closest names.</p>}
              {show("people") && lib.people.length > 0 && (
                <section aria-labelledby="r-people" className={s.section}>
                  <h2 id="r-people" className={s.heading}>
                    People
                  </h2>
                  <ul className={s.people}>
                    {lib.people.map((u) => (
                      <li key={u.id}>
                        <Link to={`/u/${u.handle}`} className={s.person}>
                          <Avatar user={u} size={40} />
                          <span className={s.personText}>
                            <span className={s.personName}>{u.name}</span>
                            <span className={s.meta}>
                              @{u.handle}
                              {u.relation ? ` · ${u.relation}` : ""}
                            </span>
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {show("library") && library > 0 && (
                <section aria-labelledby="r-lib" className={s.section}>
                  <h2 id="r-lib" className={s.heading}>
                    Library
                  </h2>
                  <ul className={s.lib}>
                    {lib.routines.map((r) => (
                      <li key={`r${r.id}`}>
                        <button type="button" className={s.libRow} onClick={() => navigate(`/log/workout?routine=${r.id}`)}>
                          <Repeat size={18} aria-hidden className={s.libIcon} />
                          <span className={s.libText}>
                            <span className={s.libName}>{r.name}</span>
                            <span className={s.meta}>
                              Routine by {userById(r.ownerId).name.split(" ")[0]} · {r.items.length} exercises
                            </span>
                          </span>
                          <span className={s.libAction}>Open</span>
                        </button>
                      </li>
                    ))}
                    {lib.meals.map((m) => (
                      <li key={`m${m.id}`}>
                        <button type="button" className={s.libRow} onClick={() => navigate(`/log/meal?saved=${m.id}`)}>
                          <Utensils size={18} aria-hidden className={s.libIcon} />
                          <span className={s.libText}>
                            <span className={s.libName}>{m.name}</span>
                            <span className={s.meta}>
                              Saved meal · <span className="num">{fmt(m.items.reduce((n, i) => n + i.calories, 0))}</span> cal
                            </span>
                          </span>
                          <span className={s.libAction}>Log it</span>
                        </button>
                      </li>
                    ))}
                    {lib.exercises.map((e) => (
                      <li key={`e${e.id}`}>
                        <button type="button" className={s.libRow} onClick={() => setInfo({ kind: "exercise", item: e })}>
                          <Dumbbell size={18} aria-hidden className={s.libIcon} />
                          <span className={s.libText}>
                            <span className={s.libName}>
                              {e.name} <MadeBy item={e} />
                            </span>
                            <span className={s.meta}>
                              Exercise · {matchedAlias(e, q) ? `Also called ${matchedAlias(e, q)} · ` : ""}
                              {e.primary.map((m) => MUSCLES[m]?.label ?? m).join(", ")} · {EQUIPMENT[e.equipment] ?? e.equipment}
                            </span>
                          </span>
                          <span className={s.libAction}>How to</span>
                        </button>
                      </li>
                    ))}
                    {lib.stretches.map((x) => (
                      <li key={`s${x.id}`}>
                        <button type="button" className={s.libRow} onClick={() => setInfo({ kind: "stretch", item: x })}>
                          <PersonStanding size={18} aria-hidden className={s.libIcon} />
                          <span className={s.libText}>
                            <span className={s.libName}>
                              {x.name} <MadeBy item={x} />
                            </span>
                            <span className={s.meta}>
                              Stretch · {x.areas.map((a) => MUSCLES[a]?.label ?? a).join(", ")} · {x.holdSec}s hold{x.perSide ? ", each side" : ""}
                            </span>
                          </span>
                          <span className={s.libAction}>How to</span>
                        </button>
                      </li>
                    ))}
                    {lib.foods.map((f) => (
                      <li key={`f${f.id}`}>
                        <div className={cx(s.libRow, s.libStatic)}>
                          <Apple size={18} aria-hidden className={s.libIcon} />
                          <span className={s.libText}>
                            <span className={s.libName}>{f.name}</span>
                            <span className={s.meta}>
                              Food · <span className="num">{fmt(f.calories)}</span> cal{f.amount ? ` · ${f.amount}` : ""}
                            </span>
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {show("posts") && posts && posts.length > 0 && (
                <section aria-labelledby="r-posts" className={s.section}>
                  <h2 id="r-posts" className={s.heading}>
                    Posts <span className="muted num">{posts.length === 30 ? "30+" : posts.length}</span>
                  </h2>
                  <div className={s.posts}>
                    {posts.map((p) => (
                      <PostCard key={p.id} post={p} />
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      </div>
      {info && <LibraryInfoSheet kind={info.kind} item={info.item} onClose={() => setInfo(null)} />}
    </>
  );
}
