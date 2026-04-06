// Supernatural Evidence — Reddit-style frontend (no framework)

// --- API ---
const API = {
  async signup({ username, email, password }) {
    const r = await fetch("/api/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, email, password }),
    });
    if (!r.ok) throw await r.json();
    return r.json();
  },

  async login({ usernameOrEmail, password }) {
    const r = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usernameOrEmail, password }),
    });
    if (!r.ok) throw await r.json();
    return r.json();
  },

  async communities({ includeMature } = {}) {
    const qs = new URLSearchParams();
    if (includeMature) qs.set("includeMature", "1");
    const r = await fetch(`/api/communities?${qs.toString()}`);
    if (!r.ok) throw await r.json();
    return r.json();
  },

  async createCommunity({ slug, title, description, rules, content_rating }) {
    const token = getToken();
    const r = await fetch("/api/communities", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ slug, title, description, rules, content_rating }),
    });
    if (!r.ok) throw await r.json();
    return r.json();
  },

  async feed({ community, sort, topWindow }) {
    const qs = new URLSearchParams();
    if (community) qs.set("community", community);
    if (sort) qs.set("sort", sort);
    if (topWindow) qs.set("topWindow", topWindow);
    const r = await fetch(`/api/se/posts?${qs.toString()}`);
    if (!r.ok) throw await r.json();
    return r.json();
  },

  async createPost({ community, title, body, file }) {
    const token = getToken();
    const fd = new FormData();
    fd.append("community", community);
    fd.append("title", title);
    fd.append("body", body || "");
    if (file) fd.append("media", file);

    const r = await fetch("/api/se/posts", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: fd,
    });
    if (!r.ok) throw await r.json();
    return r.json();
  },

  async post(id) {
    const r = await fetch(`/api/se/posts/${id}`);
    if (!r.ok) throw await r.json();
    return r.json();
  },

  async vote(postId, value) {
    const token = getToken();
    const r = await fetch(`/api/se/posts/${postId}/vote`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ value }),
    });
    if (!r.ok) throw await r.json();
    return r.json();
  },

  async comment(postId, { text, parentCommentId }) {
    const token = getToken();
    const r = await fetch(`/api/se/posts/${postId}/comment`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ text, parentCommentId: parentCommentId ?? null }),
    });
    if (!r.ok) throw await r.json();
    return r.json();
  },
};

// --- storage ---
const KEY = "se.v2";
function load() { try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch { return null; } }
function save(s) { localStorage.setItem(KEY, JSON.stringify(s)); }
function clearStore() { localStorage.removeItem(KEY); }
function getToken() { return (load()?.token) || null; }
function getUser() { return (load()?.user) || null; }

// UI preference: hide mature communities by default
function getHideMature() { return (load()?.prefs?.hideMature ?? true); }
function setHideMature(v) {
  const s = load() || {};
  s.prefs = s.prefs || {};
  s.prefs.hideMature = v;
  localStorage.setItem(KEY, JSON.stringify(s));
}

// --- DOM helpers ---
const $app = document.querySelector("#app");
function el(tag, attrs = {}, children = []) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") n.className = v;
    else if (k === "text") n.textContent = v;
    else if (k.startsWith("on") && typeof v === "function") n.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v === true) n.setAttribute(k, "");
    else if (v != null && v !== false) n.setAttribute(k, String(v));
  }
  for (const c of (Array.isArray(children) ? children : [children])) {
    if (c == null) continue;
    n.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
  }
  return n;
}
function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }

function commentTree(comments) {
  const byParent = new Map();
  for (const c of comments) {
    const key = c.parent_comment_id ?? null;
    if (!byParent.has(key)) byParent.set(key, []);
    byParent.get(key).push(c);
  }

  function renderNode(parentId, depth) {
    const kids = byParent.get(parentId) || [];
    return kids.map(c => {
      const replyInput = el("input", { class: "input", placeholder: "Reply…" });
      return el("div", { class: "notice", style: `margin-left:${Math.min(depth, 6) * 14}px` }, [
        el("strong", { text: c.username + ": " }),
        c.text,
        el("div", { class: "muted", text: c.created_at }),
        el("div", { class: "row" }, [
          replyInput,
          el("button", {
            class: "btn shrink",
            text: "Reply",
            onClick: async () => {
              const t = replyInput.value.trim();
              if (!t) return;
              if (!getToken()) { setRoute("login"); return; }
              await API.comment(route.params.id, { text: t, parentCommentId: c.id });
              setRoute("post", { id: route.params.id });
            }
          })
        ]),
        ...renderNode(c.id, depth + 1)
      ]);
    });
  }

  return renderNode(null, 0);
}

// --- router state ---
let route = { name: "home", params: { community: "", sort: "new", topWindow: "all" } };
function setRoute(name, params = {}) {
  route = { name, params: { ...route.params, ...params } };
  render();
}

// --- views ---
function viewLogin() {
  const loginId = el("input", { class: "input", placeholder: "username or email", autocomplete: "off" });
  const loginPw = el("input", { class: "input", type: "password", placeholder: "password" });

  const suUser = el("input", { class: "input", placeholder: "new username", autocomplete: "off" });
  const suEmail = el("input", { class: "input", placeholder: "email (optional)" });
  const suPw = el("input", { class: "input", type: "password", placeholder: "new password (8+ chars)" });

  return el("div", { class: "grid two" }, [
    el("section", { class: "card" }, [
      el("h1", { text: "Login", class: "brandTitle" }),
      el("p", { class: "muted", text: "Log in to post, vote, and comment." }),
      loginId,
      el("div", { style: "height:10px" }),
      loginPw,
      el("div", { style: "height:10px" }),
      el("button", {
        class: "btn btn-primary",
        text: "Login",
        onClick: async () => {
          try {
            const data = await API.login({ usernameOrEmail: loginId.value.trim(), password: loginPw.value });
            save(data);
            setRoute("home");
          } catch (e) {
            alert("Login failed.");
            console.error(e);
          }
        }
      })
    ]),

    el("section", { class: "card" }, [
      el("h1", { text: "Sign up", class: "brandTitle" }),
      suUser,
      el("div", { style: "height:10px" }),
      suEmail,
      el("div", { style: "height:10px" }),
      suPw,
      el("div", { style: "height:10px" }),
      el("button", {
        class: "btn btn-primary",
        text: "Create account",
        onClick: async () => {
          try {
            const data = await API.signup({ username: suUser.value.trim(), email: suEmail.value.trim() || undefined, password: suPw.value });
            save(data);
            setRoute("home");
          } catch (e) {
            alert("Signup failed.");
            console.error(e);
          }
        }
      })
    ])
  ]);
}

async function viewHome() {
  const wrap = el("div", { class: "grid" }, [
    el("section", { class: "card" }, [
      el("h1", { class: "brandTitle", text: "Home" }),
      el("p", { class: "muted", text: "Pick a community, then browse posts. Vote and comment like Reddit." }),
    ])
  ]);

  // community + sort controls
  const communitySelect = el("select", { class: "input" });
  const sortSelect = el("select", { class: "input" }, [
    el("option", { value: "hot", text: "Hot", selected: route.params.sort === "hot" }),
    el("option", { value: "new", text: "New", selected: route.params.sort === "new" }),
    el("option", { value: "top", text: "Top", selected: route.params.sort === "top" }),
  ]);

  const topWindowSelect = el("select", { class: "input" }, [
    el("option", { value: "day", text: "Top: 24h", selected: route.params.topWindow === "day" }),
    el("option", { value: "week", text: "Top: week", selected: route.params.topWindow === "week" }),
    el("option", { value: "all", text: "Top: all time", selected: route.params.topWindow === "all" }),
  ]);

  const hideMatureToggle = el("input", { type: "checkbox" });
  hideMatureToggle.checked = getHideMature();

  try {
    const includeMature = !getHideMature();
    const { communities } = await API.communities({ includeMature });
    communitySelect.appendChild(el("option", { value: "", text: "All communities", selected: !route.params.community }));
    for (const c of communities) {
      const label = c.content_rating === "mature" ? `se/${c.slug} — ${c.title} (NSFW)` : `se/${c.slug} — ${c.title}`;
      communitySelect.appendChild(el("option", { value: c.slug, text: label, selected: route.params.community === c.slug }));
    }

    communitySelect.onchange = () => setRoute("home", { community: communitySelect.value });
    sortSelect.onchange = () => setRoute("home", { sort: sortSelect.value });
    topWindowSelect.onchange = () => setRoute("home", { topWindow: topWindowSelect.value });
    hideMatureToggle.onchange = () => { setHideMature(!!hideMatureToggle.checked); render(); };

    wrap.appendChild(el("section", { class: "card" }, [
      el("div", { class: "row" }, [communitySelect, sortSelect, (route.params.sort === "top" ? topWindowSelect : el("div", { class: "muted", text: " " }))]),
      el("div", { class: "row" }, [
        el("label", { class: "pill" }, [hideMatureToggle, " Hide mature communities"]),
      ]),
      el("div", { class: "hr" }),
      el("div", { class: "row" }, [
        el("button", { class: "btn btn-primary", text: "Create a post", onClick: () => setRoute("create") }),
        el("button", { class: "btn", text: "Add community", onClick: () => setRoute("createCommunity") }),
      ])
    ]));

    const data = await API.feed({ community: route.params.community, sort: route.params.sort, topWindow: route.params.topWindow });

    if (data.posts.length === 0) {
      wrap.appendChild(el("div", { class: "notice" }, [
        el("strong", { text: "No posts yet." }),
        " Click Create to add the first one."
      ]));
    } else {
      for (const p of data.posts) {
        wrap.appendChild(el("section", { class: "card" }, [
          el("div", { class: "row" }, [
            el("div", { class: "pill" }, [
              `se/${p.community}`,
              p.content_rating === "mature" ? " (NSFW)" : "",
            ]),
            el("div", { class: "pill" }, ["By ", el("strong", { text: p.username })]),
            el("div", { class: "pill" }, ["Score ", el("strong", { text: String(p.score) })]),
            el("div", { class: "pill" }, ["Comments ", el("strong", { text: String(p.commentCount) })]),
          ]),
          el("div", { class: "hr" }),
          el("h2", { class: "brandTitle", text: p.title }),
          p.body ? el("p", { class: "muted", text: p.body.slice(0, 280) + (p.body.length > 280 ? "…" : "") }) : null,
          p.media_path ? (p.media_type === "video"
            ? el("video", { class: "postMedia", controls: true, src: p.media_path })
            : el("img", { class: "postMedia", src: p.media_path, alt: "Evidence" }))
            : null,
          el("div", { class: "row" }, [
            el("button", { class: "btn", text: "▲ Up", onClick: async () => { if (!getToken()) return setRoute('login'); await API.vote(p.id, 1); render(); } }),
            el("button", { class: "btn", text: "▼ Down", onClick: async () => { if (!getToken()) return setRoute('login'); await API.vote(p.id, -1); render(); } }),
            el("button", { class: "btn", text: "Clear vote", onClick: async () => { if (!getToken()) return setRoute('login'); await API.vote(p.id, 0); render(); } }),
            el("button", { class: "btn btn-primary", text: "Open", onClick: () => setRoute("post", { id: p.id }) }),
          ]),
          el("p", { class: "muted", text: `Posted: ${p.created_at}` }),
        ].filter(Boolean)));
      }
    }
  } catch (e) {
    wrap.appendChild(el("div", { class: "notice bad" }, ["Failed to load."]));
    console.error(e);
  }

  return wrap;
}

async function viewCreateCommunity() {
  if (!getToken()) return viewLogin();

  const slug = el("input", { class: "input", placeholder: "slug (lowercase, like phoenixlights)" });
  const title = el("input", { class: "input", placeholder: "Community title" });
  const desc = el("textarea", { placeholder: "Description" });
  const rules = el("textarea", { placeholder: "Rules (optional)" });
  const rating = el("select", { class: "input" }, [
    el("option", { value: "family", text: "family (default)" }),
    el("option", { value: "mature", text: "mature (NSFW)" }),
  ]);

  return el("div", { class: "grid" }, [
    el("section", { class: "card" }, [
      el("h1", { class: "brandTitle", text: "Add a community" }),
      el("p", { class: "muted", text: "Create a new community like Reddit. (Prototype: any logged-in user can create.)" }),
      el("div", { class: "hr" }),
      el("label", { class: "muted", text: "Slug" }),
      slug,
      el("div", { style: "height:10px" }),
      el("label", { class: "muted", text: "Title" }),
      title,
      el("div", { style: "height:10px" }),
      el("label", { class: "muted", text: "Description" }),
      desc,
      el("div", { style: "height:10px" }),
      el("label", { class: "muted", text: "Rules" }),
      rules,
      el("div", { style: "height:10px" }),
      el("label", { class: "muted", text: "Content rating" }),
      rating,
      el("div", { style: "height:10px" }),
      el("button", {
        class: "btn btn-primary",
        text: "Create community",
        onClick: async () => {
          try {
            await API.createCommunity({
              slug: slug.value.trim(),
              title: title.value.trim(),
              description: desc.value,
              rules: rules.value,
              content_rating: rating.value,
            });
            setRoute("home");
          } catch (e) {
            alert("Failed to create community.");
            console.error(e);
          }
        }
      }),
    ])
  ]);
}

async function viewCreate() {
  if (!getToken()) return viewLogin();

  const { communities } = await API.communities();
  const community = el("select", { class: "input" }, communities.map(c =>
    el("option", { value: c.slug, text: `se/${c.slug} — ${c.title}` })
  ));

  const title = el("input", { class: "input", placeholder: "Title" });
  const body = el("textarea", { placeholder: "Text (optional)" });
  const file = el("input", { type: "file", class: "input", accept: "image/*,video/*" });

  return el("div", { class: "grid" }, [
    el("section", { class: "card" }, [
      el("h1", { class: "brandTitle", text: "Create a post" }),
      el("p", { class: "muted", text: "Choose a community, add a title, and optionally attach media." }),
      el("div", { class: "hr" }),
      el("label", { class: "muted", text: "Community" }),
      community,
      el("div", { style: "height:10px" }),
      el("label", { class: "muted", text: "Title" }),
      title,
      el("div", { style: "height:10px" }),
      el("label", { class: "muted", text: "Text" }),
      body,
      el("div", { style: "height:10px" }),
      el("label", { class: "muted", text: "Media (optional)" }),
      file,
      el("div", { style: "height:10px" }),
      el("button", {
        class: "btn btn-primary",
        text: "Post",
        onClick: async () => {
          try {
            const f = file.files?.[0];
            const data = await API.createPost({
              community: community.value,
              title: title.value.trim(),
              body: body.value,
              file: f || null,
            });
            setRoute("post", { id: data.id });
          } catch (e) {
            alert("Failed to post.");
            console.error(e);
          }
        }
      })
    ])
  ]);
}

async function viewPost(id) {
  const wrap = el("div", { class: "grid" }, [
    el("button", { class: "btn", text: "← Back", onClick: () => setRoute("home") })
  ]);

  try {
    const data = await API.post(id);
    const p = data.post;

    wrap.appendChild(el("section", { class: "card" }, [
      el("div", { class: "row" }, [
        el("div", { class: "pill" }, [`se/${p.community}`]),
        el("div", { class: "pill" }, ["By ", el("strong", { text: p.username })]),
        el("div", { class: "pill" }, ["Score ", el("strong", { text: String(p.score) })]),
      ]),
      el("div", { class: "hr" }),
      el("h1", { class: "brandTitle", text: p.title }),
      p.body ? el("p", { class: "muted", text: p.body }) : null,
      p.media_path ? (p.media_type === "video"
        ? el("video", { class: "postMedia", controls: true, src: p.media_path })
        : el("img", { class: "postMedia", src: p.media_path, alt: "Evidence" }))
        : null,
      el("div", { class: "row" }, [
        el("button", { class: "btn", text: "▲ Up", onClick: async () => { if (!getToken()) return setRoute('login'); await API.vote(p.id, 1); setRoute('post',{id:p.id}); } }),
        el("button", { class: "btn", text: "▼ Down", onClick: async () => { if (!getToken()) return setRoute('login'); await API.vote(p.id, -1); setRoute('post',{id:p.id}); } }),
        el("button", { class: "btn", text: "Clear vote", onClick: async () => { if (!getToken()) return setRoute('login'); await API.vote(p.id, 0); setRoute('post',{id:p.id}); } }),
      ]),
      el("p", { class: "muted", text: `Posted: ${p.created_at}` }),
    ].filter(Boolean)));

    const input = el("input", { class: "input", placeholder: "Write a comment" });
    wrap.appendChild(el("section", { class: "card" }, [
      el("h2", { class: "brandTitle", text: "Comments" }),
      el("div", { class: "row" }, [
        input,
        el("button", {
          class: "btn btn-primary shrink",
          text: "Send",
          onClick: async () => {
            const t = input.value.trim();
            if (!t) return;
            if (!getToken()) return setRoute("login");
            await API.comment(id, { text: t, parentCommentId: null });
            setRoute("post", { id });
          }
        })
      ]),
      el("div", { class: "hr" }),
      ...(data.comments.length ? commentTree(data.comments) : [el("p", { class: "muted", text: "No comments yet." })])
    ]));
  } catch (e) {
    wrap.appendChild(el("div", { class: "notice bad" }, ["Post not found."]));
    console.error(e);
  }

  return wrap;
}

function viewProfile() {
  const user = getUser();
  if (!user) return viewLogin();

  return el("div", { class: "grid" }, [
    el("section", { class: "card" }, [
      el("h1", { class: "brandTitle", text: "Profile" }),
      el("div", { class: "pill" }, ["Username ", el("strong", { text: user.username })]),
      user.email ? el("div", { class: "pill" }, ["Email ", el("strong", { text: user.email })]) : null,
      el("p", { class: "muted", text: "(Text notifications removed as requested.)" })
    ].filter(Boolean))
  ]);
}

// --- render ---
async function render() {
  document.querySelector("#navHome").onclick = () => setRoute("home");
  document.querySelector("#navCreate").onclick = () => setRoute("create");
  document.querySelector("#navProfile").onclick = () => setRoute("profile");
  document.querySelector("#navLogout").onclick = () => { clearStore(); setRoute("home"); };

  clear($app);

  if (route.name === "login") {
    $app.appendChild(viewLogin());
    return;
  }

  if (route.name === "create") {
    $app.appendChild(await viewCreate());
    return;
  }

  if (route.name === "createCommunity") {
    $app.appendChild(await viewCreateCommunity());
    return;
  }

  if (route.name === "post") {
    $app.appendChild(await viewPost(route.params.id));
    return;
  }

  if (route.name === "profile") {
    $app.appendChild(viewProfile());
    return;
  }

  // default: home feed
  $app.appendChild(await viewHome());
}

render();
