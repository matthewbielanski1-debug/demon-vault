
import { useEffect, useMemo, useState } from "react";
import { supabase } from "./supabaseClient";
import "./App.css";

const sections = [
  "Home",
  "Demon Index",
  "Gacha",
  "Collection",
  "Trading",
  "Shop",
  "Leaderboard",
];

const STORAGE_KEY = "demon-vault-save-v2";
const MAX_PACKS = 10;
const PACK_INTERVAL = 10 * 60 * 1000;

const emptyGame = {
  packs: 10,
  inventory: [],
  nextPackAt: null,
};

function getLegacySave() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return null;

    const data = JSON.parse(saved);

    return {
      packs: Math.min(MAX_PACKS, Math.max(0, Number(data.packs ?? 10))),
      inventory: Array.isArray(data.inventory) ? data.inventory : [],
      nextPackAt: data.nextPackAt || null,
    };
  } catch {
    return null;
  }
}

// Rarity is permanently determined by AREDL rank.
function getRarity(position) {
  if (position === 1) return "Exotic";
  if (position >= 2 && position <= 10) return "Mythic";
  if (position >= 11 && position <= 35) return "Legendary";
  if (position >= 36 && position <= 100) return "Epic";
  if (position >= 101 && position <= 400) return "Rare";
  if (position >= 401 && position <= 950) return "Uncommon";
  if (position >= 951 && position <= 1701) return "Common";
  return "Common";
}

function AuthScreen() {
  const [mode, setMode] = useState("login");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setMessage("");

    const cleanEmail = email.trim().toLowerCase();
    const cleanUsername = username.trim();

    if (!cleanEmail || !password) {
      setError("Please enter your email and password.");
      return;
    }

    if (mode === "signup") {
      if (cleanUsername.length < 3 || cleanUsername.length > 20) {
        setError("Your username must be between 3 and 20 characters.");
        return;
      }

      if (!/^[a-zA-Z0-9_]+$/.test(cleanUsername)) {
        setError("Usernames can only use letters, numbers, and underscores.");
        return;
      }

      if (password.length < 8) {
        setError("Your password must be at least 8 characters.");
        return;
      }
    }

    setBusy(true);

    try {
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            data: {
              username: cleanUsername,
            },
            emailRedirectTo: window.location.origin,
          },
        });

        if (error) throw error;

        if (!data.session) {
          setMessage(
            "Account created! Check your email for a confirmation link before logging in."
          );
        } else {
          setMessage("Your account has been created!");
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });

        if (error) throw error;
      }
    } catch (err) {
      console.error("Authentication error:", err);
      setError(err.message || "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-screen">
      <div className="auth-box">
        <div className="auth-logo">
          <span className="brand-mark">DV</span>
          <span>
            DEMON<span className="brand-light">VAULT</span>
          </span>
        </div>

        <div className="eyebrow">THE DEMON COLLECTION GAME</div>

        <h1>{mode === "login" ? "Welcome back." : "Join the vault."}</h1>

        <p className="auth-description">
          {mode === "login"
            ? "Log in to access your demon collection."
            : "Create an account and start collecting."}
        </p>

        <form onSubmit={handleSubmit} className="auth-form">
          {mode === "signup" && (
            <label>
              USERNAME
              <input
                type="text"
                placeholder="Choose a username"
                value={username}
                onChange={event => setUsername(event.target.value)}
                maxLength={20}
                autoComplete="username"
              />
            </label>
          )}

          <label>
            EMAIL
            <input
              type="email"
              placeholder="Enter your email"
              value={email}
              onChange={event => setEmail(event.target.value)}
              autoComplete="email"
            />
          </label>

          <label>
            PASSWORD
            <input
              type="password"
              placeholder="Enter your password"
              value={password}
              onChange={event => setPassword(event.target.value)}
              autoComplete={
                mode === "login" ? "current-password" : "new-password"
              }
            />
          </label>

          {error && <p className="auth-error">{error}</p>}
          {message && <p className="auth-message">{message}</p>}

          <button
            className="primary-btn auth-submit"
            type="submit"
            disabled={busy}
          >
            {busy
              ? "PLEASE WAIT..."
              : mode === "login"
                ? "LOG IN"
                : "CREATE ACCOUNT"}
          </button>
        </form>

        <div className="auth-switch">
          {mode === "login" ? (
            <>
              Don't have an account?{" "}
              <button
                type="button"
                onClick={() => {
                  setMode("signup");
                  setError("");
                  setMessage("");
                }}
              >
                Sign up
              </button>
            </>
          ) : (
            <>
              Already have an account?{" "}
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setError("");
                  setMessage("");
                }}
              >
                Log in
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function App() {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [accountReady, setAccountReady] = useState(false);
  const [accountError, setAccountError] = useState("");
  const [profileUsername, setProfileUsername] = useState("");

  const [page, setPage] = useState("Home");
  const [savedGame, setSavedGame] = useState(emptyGame);

  const [opened, setOpened] = useState([]);
  const [opening, setOpening] = useState(false);

  const [demons, setDemons] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");
  const [currentTime, setCurrentTime] = useState(Date.now());

  const { packs, inventory, nextPackAt } = savedGame;

  // Check whether someone is already logged in.
  useEffect(() => {
    let active = true;

    supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;

      if (error) {
        console.error(error);
      }

      setUser(data.session?.user ?? null);
      setAuthLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      setAccountReady(false);
      setAccountError("");
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  // Load this player's private database save.
  useEffect(() => {
    if (!user) {
      setSavedGame(emptyGame);
      setProfileUsername("");
      setAccountReady(false);
      return;
    }

    let active = true;

    async function loadAccount() {
      setAccountReady(false);
      setAccountError("");

      try {
        const { data: profile, error: profileError } = await supabase
          .from("profiles")
          .select("username")
          .eq("id", user.id)
          .single();

        if (profileError) throw profileError;

        const { data: save, error: saveError } = await supabase
          .from("player_saves")
          .select("packs, inventory, next_pack_at")
          .eq("user_id", user.id)
          .maybeSingle();

        if (saveError) throw saveError;

        let playerSave = save;

        if (!playerSave) {
          const { data: newSave, error: createError } = await supabase
            .from("player_saves")
            .insert({ user_id: user.id })
            .select("packs, inventory, next_pack_at")
            .single();

          if (createError) throw createError;
          playerSave = newSave;
        }

        let game = {
          packs: Math.min(MAX_PACKS, Math.max(0, Number(playerSave.packs ?? 10))),
          inventory: Array.isArray(playerSave.inventory)
            ? playerSave.inventory
            : [],
          nextPackAt: playerSave.next_pack_at
            ? new Date(playerSave.next_pack_at).getTime()
            : null,
        };

        // Offer to transfer an older local collection into this account.
        const legacy = getLegacySave();

        const databaseIsEmpty =
          game.packs === 10 &&
          game.inventory.length === 0 &&
          game.nextPackAt === null;

        if (legacy && databaseIsEmpty) {
          const shouldImport = window.confirm(
            "We found an older Demon Vault save on this computer. Would you like to transfer its packs and cards into this account?"
          );

          if (shouldImport) {
            game = legacy;
          }

          localStorage.removeItem(STORAGE_KEY);
        } else if (legacy) {
          localStorage.removeItem(STORAGE_KEY);
        }

        if (!active) return;

        setProfileUsername(profile.username);
        setSavedGame(game);
        setAccountReady(true);
      } catch (err) {
        console.error("Could not load player account:", err);

        if (active) {
          setAccountError(
            err.message || "Could not load your account data."
          );
        }
      }
    }

    loadAccount();

    return () => {
      active = false;
    };
  }, [user]);

  // Save changes to this player's database record.
  useEffect(() => {
    if (!user || !accountReady) return;

    async function saveAccount() {
      const { error } = await supabase
        .from("player_saves")
        .upsert({
          user_id: user.id,
          packs,
          inventory,
          next_pack_at: nextPackAt
            ? new Date(nextPackAt).toISOString()
            : null,
          updated_at: new Date().toISOString(),
        });

      if (error) {
        console.error("Could not save Demon Vault progress:", error);
      }
    }

    saveAccount();
  }, [savedGame, user, accountReady, packs, inventory, nextPackAt]);

  // Load all ranked demons.
  useEffect(() => {
    fetch("/aredl-levels.json")
      .then(response => {
        if (!response.ok) {
          throw new Error("Could not load demon database.");
        }
        return response.json();
      })
      .then(data => {
        const ranked = data
          .filter(demon =>
            demon.position >= 1 &&
            demon.position <= 1701 &&
            demon.status === "MainList"
          )
          .sort((a, b) => a.position - b.position);

        setDemons(ranked);
        setLoading(false);
      })
      .catch(error => {
        setLoadError(error.message);
        setLoading(false);
      });
  }, []);

  // Pack regeneration and countdown.
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = Date.now();
      setCurrentTime(now);

      setSavedGame(current => {
        if (current.packs >= MAX_PACKS) {
          if (current.nextPackAt !== null) {
            return { ...current, nextPackAt: null };
          }
          return current;
        }

        if (!current.nextPackAt) {
          return {
            ...current,
            nextPackAt: now + PACK_INTERVAL,
          };
        }

        if (now < current.nextPackAt) return current;

        const packsEarned =
          1 + Math.floor((now - current.nextPackAt) / PACK_INTERVAL);

        const newPacks = Math.min(
          MAX_PACKS,
          current.packs + packsEarned
        );

        return {
          ...current,
          packs: newPacks,
          nextPackAt:
            newPacks >= MAX_PACKS
              ? null
              : current.nextPackAt + packsEarned * PACK_INTERVAL,
        };
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, []);

  const filteredDemons = useMemo(() => {
    const query = search.trim().toLowerCase();

    if (!query) return demons;

    return demons.filter(demon =>
      demon.name.toLowerCase().includes(query) ||
      String(demon.position).includes(query)
    );
  }, [demons, search]);

  // Pick a random demon. Its rarity comes from its rank.
  function createCard() {
    if (demons.length === 0) return null;

    const selected =
      demons[Math.floor(Math.random() * demons.length)];

    const rarity = getRarity(selected.position);

    return {
      ...selected,
      rarity,
      color: rarity === "Exotic" ? "red" : "purple",
      icon: rarity === "Exotic" ? "☠" : "◈",
    };
  }

  // Open one pack and receive five cards.
  function openPack() {
    if (!accountReady || packs <= 0 || opening || demons.length === 0) return;

    const now = Date.now();

    setSavedGame(current => ({
      ...current,
      packs: Math.max(0, current.packs - 1),
      nextPackAt:
        current.packs >= MAX_PACKS
          ? now + PACK_INTERVAL
          : current.nextPackAt || now + PACK_INTERVAL,
    }));

    setOpening(true);
    setOpened([]);

    window.setTimeout(() => {
      const newCards = Array.from(
        { length: 5 },
        () => createCard()
      ).filter(Boolean);

      setOpened(newCards);

      setSavedGame(current => ({
        ...current,
        inventory: [...current.inventory, ...newCards],
      }));

      setOpening(false);
    }, 1400);
  }

  // Give every demon its correct rarity everywhere.
  function makeCard(demon) {
    const rarity = getRarity(demon.position);

    return {
      ...demon,
      rank: `#${demon.position}`,
      rarity,
      color: rarity === "Exotic" ? "red" : "purple",
      icon: rarity === "Exotic" ? "☠" : "◈",
    };
  }

  function formatTimer() {
    if (packs >= MAX_PACKS) return "FULL";

    const remaining = Math.max(
      0,
      (nextPackAt || currentTime + PACK_INTERVAL) - currentTime
    );

    const minutes = Math.floor(remaining / 60000);
    const seconds = Math.floor((remaining % 60000) / 1000);

    return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }

  async function handleLogout() {
    const { error } = await supabase.auth.signOut();

    if (error) {
      console.error("Logout error:", error);
      alert(error.message);
    }
  }

  if (authLoading) {
    return <div className="auth-screen">Loading Demon Vault...</div>;
  }

  if (!user) {
    return <AuthScreen />;
  }

  if (accountError) {
    return (
      <div className="auth-screen">
        <div className="auth-box">
          <h2>Couldn't load your account</h2>
          <p className="auth-error">{accountError}</p>
          <button className="secondary-btn" onClick={handleLogout}>
            LOG OUT
          </button>
        </div>
      </div>
    );
  }

  if (!accountReady) {
    return <div className="auth-screen">Loading your Demon Vault account...</div>;
  }

  return (
    <div className="app">
      <header className="topbar">
        <button className="brand" onClick={() => setPage("Home")}>
          <span className="brand-mark">DV</span>
          <span>
            DEMON<span className="brand-light">VAULT</span>
          </span>
        </button>

        <nav>
          {sections.map(section => (
            <button
              key={section}
              className={page === section ? "nav-link active" : "nav-link"}
              onClick={() => {
                setPage(section);
                setOpened([]);
              }}
            >
              {section}
            </button>
          ))}
        </nav>

        <div className="account-area">
          <span className="account-username">
            {profileUsername || user.email}
          </span>
          <button className="logout-btn" onClick={handleLogout}>
            LOG OUT
          </button>
        </div>

        <div className="wallet">
          <span>◈</span> {packs}/10
          <span className="coin-label">PACKS</span>
        </div>
      </header>

      <main className="main">
        {page === "Home" && (
          <>
            <div className="welcome">
              <div>
                <div className="eyebrow">THE DEMON COLLECTION GAME</div>
                <h1>
                  Welcome to <span>Demon Vault.</span>
                </h1>
                <p>Collect. Discover. Trade. Build the ultimate demon collection.</p>
                <button className="primary-btn" onClick={() => setPage("Gacha")}>
                  EXPLORE PACKS <span>→</span>
                </button>
              </div>
              <div className="welcome-symbol">◈</div>
            </div>

            <div className="stats">
              <div>
                <span>YOUR PACKS</span>
                <strong>{packs}/10</strong>
              </div>
              <div>
                <span>DEMONS OWNED</span>
                <strong>{inventory.length}</strong>
              </div>
              <div>
                <span>RANKED DEMONS</span>
                <strong>{demons.length.toLocaleString()}</strong>
              </div>
            </div>

            <SectionTitle
              title="TOP RANKED DEMONS"
              subtitle="The highest ranked Extreme Demons"
            />

            {loading ? (
              <EmptyState text="Loading the AREDL demon database..." />
            ) : loadError ? (
              <EmptyState text={`${loadError} Make sure public/aredl-levels.json exists.`} />
            ) : (
              <div className="card-grid">
                {demons.slice(0, 4).map(demon => (
                  <DemonCard key={demon.id} demon={makeCard(demon)} />
                ))}
              </div>
            )}

            <div className="callout">
              <div>
                <span className="eyebrow">YOUR NEXT DISCOVERY</span>
                <h2>What's inside?</h2>
                <p>Open a pack and see what you find.</p>
              </div>
              <button className="primary-btn" onClick={() => setPage("Gacha")}>
                OPEN A PACK →
              </button>
            </div>
          </>
        )}

        {page === "Demon Index" && (
          <>
            <SectionTitle
              title="THE DEMON INDEX"
              subtitle={`${demons.length.toLocaleString()} ranked Extreme Demons from AREDL`}
            />

            <input
              className="demon-search"
              type="text"
              placeholder="Search demon name or rank..."
              value={search}
              onChange={event => setSearch(event.target.value)}
            />

            {loading ? (
              <EmptyState text="Loading all ranked demons..." />
            ) : loadError ? (
              <EmptyState text={`${loadError} Make sure public/aredl-levels.json exists.`} />
            ) : (
              <>
                <p className="index-count">
                  Showing {filteredDemons.length.toLocaleString()} demons
                </p>

                <div className="card-grid">
                  {filteredDemons.map(demon => (
                    <DemonCard key={demon.id} demon={makeCard(demon)} />
                  ))}
                </div>

                {filteredDemons.length === 0 && (
                  <EmptyState text="No demons found. Try another search." />
                )}
              </>
            )}
          </>
        )}

        {page === "Gacha" && (
          <>
            <SectionTitle
              title="PACK OPENING"
              subtitle="Open packs to discover five new demons."
            />

            <div className="pack-area">
              <div className={`pack-art ${opening ? "pack-opening" : ""}`}>
                <div className="pack-symbol">◈</div>
                <div className="pack-name">
                  DEMON<br />PACK
                </div>
                <span>COLLECTOR SERIES</span>
              </div>

              <h2>Standard Demon Pack</h2>
              <p>Five random demon cards in every pack.</p>

              <div className="pack-storage">
                <strong>{packs} / 10 PACKS</strong>

                <div className="pack-storage-bar">
                  <div style={{ width: `${packs * 10}%` }} />
                </div>

                <p>
                  {packs >= MAX_PACKS
                    ? "Your pack storage is full!"
                    : `Next pack in ${formatTimer()}`}
                </p>
              </div>

              <button
                className="primary-btn"
                disabled={opening || packs <= 0 || demons.length === 0 || loading}
                onClick={openPack}
              >
                {opening
                  ? "OPENING..."
                  : packs <= 0
                    ? "NO PACKS AVAILABLE"
                    : "OPEN PACK"}
              </button>

              {loading && (
                <p className="result-message">Loading the demon database...</p>
              )}

              {loadError && (
                <p className="result-message">{loadError}</p>
              )}

              {opening && (
                <p className="result-message">Discovering your five demons...</p>
              )}

              {opened.length > 0 && (
                <div className="reveal">
                  <span className="eyebrow">YOU DISCOVERED FIVE DEMONS!</span>

                  <div className="card-grid">
                    {opened.map((card, index) => (
                      <DemonCard
                        key={`${card.id}-${index}`}
                        demon={card}
                      />
                    ))}
                  </div>

                  <button
                    className="secondary-btn"
                    onClick={() => setOpened([])}
                  >
                    CONTINUE
                  </button>
                </div>
              )}
            </div>
          </>
        )}

        {page === "Collection" && (
          <>
            <SectionTitle
              title="YOUR COLLECTION"
              subtitle={`${inventory.length} cards collected`}
            />

            {inventory.length ? (
              <div className="card-grid">
                {inventory.map((demon, index) => (
                  <DemonCard
                    key={`${demon.id}-${index}`}
                    demon={makeCard(demon)}
                  />
                ))}
              </div>
            ) : (
              <EmptyState text="Your collection is empty. Open a pack to discover your first demons." />
            )}
          </>
        )}

        {page === "Trading" && (
          <>
            <SectionTitle
              title="TRADING"
              subtitle="Exchange demons with your friends."
            />
            <EmptyState text="Player trading is coming in the next development stage." />
          </>
        )}

        {page === "Shop" && (
          <>
            <SectionTitle
              title="THE SHOP"
              subtitle="Your pack supply."
            />

            <div className="shop-item">
              <div className="pack-mini">◈</div>
              <div>
                <h3>Standard Demon Pack</h3>
                <p>Five random demon cards. One free pack every 10 minutes.</p>
              </div>
              <button
                className="primary-btn"
                onClick={() => setPage("Gacha")}
              >
                VIEW PACKS
              </button>
            </div>
          </>
        )}

        {page === "Leaderboard" && (
          <>
            <SectionTitle
              title="LEADERBOARD"
              subtitle="The top collectors in Demon Vault."
            />
            <EmptyState text="Leaderboards will appear when player accounts are connected." />
          </>
        )}
      </main>

      <footer>
        DEMON VAULT <span>·</span> AN UNOFFICIAL DEMON COLLECTING GAME
      </footer>
    </div>
  );
}

function SectionTitle({ title, subtitle }) {
  return (
    <div className="section-title">
      <div>
        <h2>{title}</h2>
        <p>{subtitle}</p>
      </div>
    </div>
  );
}

// Demon card with an actual Geometry Dash level thumbnail.
function DemonCard({ demon }) {
  const [thumbnailFailed, setThumbnailFailed] = useState(false);

  const rarityClass = (demon.rarity || "Common")
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "");

  const oldGriefClass = rarityClass === "exotic" ? "rarity-grief" : "";

  const thumbnailUrl = demon.level_id
    ? `https://levelthumbs.prevter.me/thumbnail/${encodeURIComponent(demon.level_id)}`
    : null;

  return (
    <div
      className={`demon-card ${demon.color || "purple"} rarity-${rarityClass} ${oldGriefClass}`}
    >
      <div className="card-top">
        <span>EXTREME DEMON</span>
        <span>{demon.rank || `#${demon.position}`}</span>
      </div>

      <div className="demon-art">
        {thumbnailUrl && !thumbnailFailed ? (
          <img
            src={thumbnailUrl}
            alt={`${demon.name} Geometry Dash level thumbnail`}
            loading="lazy"
            onError={() => setThumbnailFailed(true)}
          />
        ) : (
          <span>{demon.icon || "◈"}</span>
        )}
      </div>

      <div className="card-info">
        <div className="rarity">{demon.rarity || "Common"}</div>
        <h3>{demon.name}</h3>
        <p>Level ID: {demon.level_id ?? "Unknown"}</p>
      </div>
    </div>
  );
}

function EmptyState({ text }) {
  return (
    <div className="empty-state">
      <span>◈</span>
      <p>{text}</p>
    </div>
  );
}

export default App;
