import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { MessageCircle } from "lucide-react";
import type { Reaction } from "../data/types";
import { useStore } from "../state/store";
import { TopBar } from "../components/AppShell";
import { PostCard } from "../components/PostCard";
import { Comments } from "../components/Comments";
import { morph } from "../motion/morph";
import { Avatar, EmptyState } from "../components/ui";
import s from "./PostDetail.module.css";

export default function PostDetail() {
  const { id } = useParams();
  const { hash } = useLocation();
  const { state, userById, fetchPost, me } = useStore();
  const navigate = useNavigate();
  const post = state.posts.find((p) => p.id === id);
  const [lookedUp, setLookedUp] = useState(false);

  // Opened from a link or notification: the post may not be in the feed cache yet.
  useEffect(() => {
    if (!id) return;
    setLookedUp(false);
    fetchPost(id).finally(() => setLookedUp(true));
    // fetchPost changes identity with every store update; fetch once per id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    if (hash === "#comment") document.getElementById("comment")?.focus();
  }, [hash]);

  if (!post && !lookedUp) return <TopBar title="Post" back />;
  if (!post) {
    return (
      <>
        <TopBar title="Post" back />
        <EmptyState icon={MessageCircle} title="This post is gone">
          It may have been deleted. <Link to="/">Back to the feed</Link>
        </EmptyState>
      </>
    );
  }

  const author = userById(post.userId);
  const byPerson = new Map<string, string>();
  for (const [emoji, ids] of Object.entries(post.reactions) as [Reaction, string[]][]) for (const uid of ids) byPerson.set(uid, (byPerson.get(uid) ?? "") + emoji);
  const reactors = [...byPerson].map(([uid, emoji]) => ({ emoji, user: userById(uid) }));

  // Back to the list it came from, with the page folding into its card there.
  const goBack = () =>
    morph({
      go: () => (window.history.state?.idx > 0 ? navigate(-1) : navigate("/")),
      from: document.querySelector(`[data-post-open="${post.id}"]`),
      to: `[data-post="${post.id}"]`,
      name: "post",
      back: true,
    });

  return (
    <>
      <TopBar title={post.userId === me.id ? "Your post" : `${author.name.split(" ")[0]}’s post`} back onBack={goBack} />
      <div className={`page ${s.page}`}>
        <div className={s.post}>
          <PostCard post={post} detail />
        </div>

        {reactors.length > 0 && (
          <section aria-labelledby="reacted" className={s.section}>
            <h2 id="reacted" className={s.heading}>
              Cheered by
            </h2>
            <ul className={s.reactors}>
              {reactors.map(({ emoji, user }) => (
                <li key={user.id}>
                  <Link to={`/u/${user.handle}`} className={s.reactor}>
                    <Avatar user={user} size={28} />
                    <span>{user.id === me.id ? "You" : user.name.split(" ")[0]}</span>
                    <span aria-label={`reacted ${emoji}`}>{emoji}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section aria-labelledby="comments" className={s.section}>
          <h2 id="comments" className={s.heading}>
            Comments <span className="num muted">{post.comments.length}</span>
          </h2>
          <Comments post={post} inputId="comment" />
        </section>
      </div>
    </>
  );
}
