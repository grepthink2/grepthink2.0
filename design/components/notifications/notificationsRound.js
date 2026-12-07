/* The 2026-11-19 round (header notifications and profile pages) compiled for pages whose components/bundle.js predates it:
   NotificationsBell, NotificationsPanel, NotificationItem (+NotificationIcon, NotificationsModel), HeaderActions, ProfileMenu (the
   header family's 36px button), PersonLink (+PersonHoverCard), ProfilePage (+ProfileHeader, ProfileTeams, ProfileStaffLinks,
   PeopleModel). Assigns them into window.GrepThinkDesignSystem_36e7e3 after the bundle; inert once the bundle carries
   NotificationsBell. Built from components/notifications/, components/people/, navigation/ProfileMenu.jsx, navigation/HeaderActions.jsx
   and display/PersonLink.jsx — edit those, not this file. */
(() => {
  var __create = Object.create;
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __getProtoOf = Object.getPrototypeOf;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __commonJS = (cb, mod) => function __require() {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
    // If the importer is in node compatibility mode or this is not an ESM
    // file that has been converted to a CommonJS file using a Babel-
    // compatible transform (i.e. "__esModule" has not been set), then set
    // "default" to the CommonJS "module.exports" for node compatibility.
    isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
    mod
  ));

  // shim:react
  var require_react = __commonJS({
    "shim:react"(exports, module) {
      module.exports = window.React;
    }
  });

  // kit:feedback/Popover.jsx
  var require_Popover = __commonJS({
    "kit:feedback/Popover.jsx"(exports, module) {
      module.exports = window.GrepThinkDesignSystem_36e7e3;
    }
  });

  // kit:feedback/Menu.jsx
  var require_Menu = __commonJS({
    "kit:feedback/Menu.jsx"(exports, module) {
      module.exports = window.GrepThinkDesignSystem_36e7e3;
    }
  });

  // kit:display/Avatar.jsx
  var require_Avatar = __commonJS({
    "kit:display/Avatar.jsx"(exports, module) {
      module.exports = window.GrepThinkDesignSystem_36e7e3;
    }
  });

  // kit:display/Badge.jsx
  var require_Badge = __commonJS({
    "kit:display/Badge.jsx"(exports, module) {
      module.exports = window.GrepThinkDesignSystem_36e7e3;
    }
  });

  // kit:display/NewDot.jsx
  var require_NewDot = __commonJS({
    "kit:display/NewDot.jsx"(exports, module) {
      module.exports = window.GrepThinkDesignSystem_36e7e3;
    }
  });

  // kit:primitives/IconButton.jsx
  var require_IconButton = __commonJS({
    "kit:primitives/IconButton.jsx"(exports, module) {
      module.exports = window.GrepThinkDesignSystem_36e7e3;
    }
  });

  // kit:primitives/Button.jsx
  var require_Button = __commonJS({
    "kit:primitives/Button.jsx"(exports, module) {
      module.exports = window.GrepThinkDesignSystem_36e7e3;
    }
  });

  // kit:navigation/SegmentedControl.jsx
  var require_SegmentedControl = __commonJS({
    "kit:navigation/SegmentedControl.jsx"(exports, module) {
      module.exports = window.GrepThinkDesignSystem_36e7e3;
    }
  });

  // kit:feedback/EmptyState.jsx
  var require_EmptyState = __commonJS({
    "kit:feedback/EmptyState.jsx"(exports, module) {
      module.exports = window.GrepThinkDesignSystem_36e7e3;
    }
  });

  // kit:display/UnreadBadge.jsx
  var require_UnreadBadge = __commonJS({
    "kit:display/UnreadBadge.jsx"(exports, module) {
      module.exports = window.GrepThinkDesignSystem_36e7e3;
    }
  });

  // kit:display/Tag.jsx
  var require_Tag = __commonJS({
    "kit:display/Tag.jsx"(exports, module) {
      module.exports = window.GrepThinkDesignSystem_36e7e3;
    }
  });

  // kit:display/Card.jsx
  var require_Card = __commonJS({
    "kit:display/Card.jsx"(exports, module) {
      module.exports = window.GrepThinkDesignSystem_36e7e3;
    }
  });

  // ../project/components/navigation/ProfileMenu.jsx
  var import_react = __toESM(require_react());
  var import_Popover = __toESM(require_Popover());
  var import_Menu = __toESM(require_Menu());
  var import_Avatar = __toESM(require_Avatar());
  var import_Badge = __toESM(require_Badge());
  var import_NewDot = __toESM(require_NewDot());
  var I = ({ d, size = 16 }) => /* @__PURE__ */ import_react.default.createElement("svg", { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true" }, d);
  var UserGlyph = () => /* @__PURE__ */ import_react.default.createElement(I, { size: 18, d: /* @__PURE__ */ import_react.default.createElement(import_react.default.Fragment, null, /* @__PURE__ */ import_react.default.createElement("path", { d: "M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" }), /* @__PURE__ */ import_react.default.createElement("circle", { cx: "12", cy: "7", r: "4" })) });
  var Chevron = () => /* @__PURE__ */ import_react.default.createElement(I, { d: /* @__PURE__ */ import_react.default.createElement("path", { d: "m6 9 6 6 6-6" }) });
  var Eye = () => /* @__PURE__ */ import_react.default.createElement(I, { d: /* @__PURE__ */ import_react.default.createElement(import_react.default.Fragment, null, /* @__PURE__ */ import_react.default.createElement("path", { d: "M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" }), /* @__PURE__ */ import_react.default.createElement("circle", { cx: "12", cy: "12", r: "3" })) });
  var Gear = () => /* @__PURE__ */ import_react.default.createElement(I, { d: /* @__PURE__ */ import_react.default.createElement(import_react.default.Fragment, null, /* @__PURE__ */ import_react.default.createElement("circle", { cx: "12", cy: "12", r: "3" }), /* @__PURE__ */ import_react.default.createElement("path", { d: "M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" })) });
  var Info = () => /* @__PURE__ */ import_react.default.createElement(I, { d: /* @__PURE__ */ import_react.default.createElement(import_react.default.Fragment, null, /* @__PURE__ */ import_react.default.createElement("circle", { cx: "12", cy: "12", r: "10" }), /* @__PURE__ */ import_react.default.createElement("path", { d: "M12 16v-4M12 8h.01" })) });
  var LogOutGlyph = () => /* @__PURE__ */ import_react.default.createElement(I, { d: /* @__PURE__ */ import_react.default.createElement(import_react.default.Fragment, null, /* @__PURE__ */ import_react.default.createElement("path", { d: "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" }), /* @__PURE__ */ import_react.default.createElement("path", { d: "m16 17 5-5-5-5M21 12H9" })) });
  function ProfileMenu({
    name = "",
    avatarUrl,
    schools = [],
    currentSchoolId,
    onPickSchool,
    teaching = false,
    previewing = false,
    onTogglePreview,
    onSettings,
    onWhatsNew,
    onLogout,
    unseen = false,
    defaultOpen = false,
    className = ""
  }) {
    const [open, setOpen] = import_react.default.useState(defaultOpen);
    const buttonRef = import_react.default.useRef(null);
    const wrapRef = import_react.default.useRef(null);
    const descId = import_react.default.useId();
    const close = () => {
      setOpen(false);
      const a = document.activeElement;
      if (buttonRef.current && (!a || a === document.body || wrapRef.current && wrapRef.current.contains(a))) buttonRef.current.focus();
    };
    const pick = (fn) => () => {
      close();
      if (fn) fn();
    };
    const onBlur = (e) => {
      if (open && wrapRef.current && e.relatedTarget && !wrapRef.current.contains(e.relatedTarget)) setOpen(false);
    };
    const twoSchools = schools.length > 1;
    const trigger = /* @__PURE__ */ import_react.default.createElement(
      "button",
      {
        ref: buttonRef,
        type: "button",
        className: "gt-profile-menu__button",
        "aria-label": "Profile menu",
        "aria-haspopup": "menu",
        "aria-expanded": open,
        "aria-describedby": unseen ? descId : void 0,
        onClick: () => setOpen((v) => !v)
      },
      /* @__PURE__ */ import_react.default.createElement("span", { className: "gt-profile-menu__avatar" }, avatarUrl ? /* @__PURE__ */ import_react.default.createElement(import_Avatar.Avatar, { src: avatarUrl, name, size: "sm", decorative: true }) : /* @__PURE__ */ import_react.default.createElement("span", { className: "gt-profile-menu__icon" }, /* @__PURE__ */ import_react.default.createElement(UserGlyph, null)), unseen && /* @__PURE__ */ import_react.default.createElement(import_NewDot.NewDot, { ring: true, className: "gt-profile-menu__dot" })),
      /* @__PURE__ */ import_react.default.createElement("span", { className: "gt-profile-menu__chevron" }, /* @__PURE__ */ import_react.default.createElement(Chevron, null))
    );
    return /* @__PURE__ */ import_react.default.createElement("div", { className: ["gt-profile-menu", className].filter(Boolean).join(" "), ref: wrapRef, onBlur }, /* @__PURE__ */ import_react.default.createElement(import_Popover.Popover, { open, onClose: close, placement: "bottom", align: "end", padded: false, anchor: trigger }, /* @__PURE__ */ import_react.default.createElement(import_Menu.Menu, { ariaLabel: "Profile", autoFocus: true, onClose: close }, twoSchools && /* @__PURE__ */ import_react.default.createElement(import_Menu.MenuGroup, { label: "School" }, schools.map((s) => /* @__PURE__ */ import_react.default.createElement(import_Menu.MenuItem, { key: s.id, radio: true, checked: s.id === currentSchoolId, onSelect: pick(() => onPickSchool && onPickSchool(s.id)) }, s.name))), twoSchools && /* @__PURE__ */ import_react.default.createElement(import_Menu.MenuSeparator, null), teaching && /* @__PURE__ */ import_react.default.createElement(import_Menu.MenuItem, { icon: /* @__PURE__ */ import_react.default.createElement(Eye, null), onSelect: pick(onTogglePreview) }, previewing ? "Instructor view" : "View class as student"), /* @__PURE__ */ import_react.default.createElement(import_Menu.MenuItem, { icon: /* @__PURE__ */ import_react.default.createElement(Gear, null), onSelect: pick(onSettings) }, "Settings"), /* @__PURE__ */ import_react.default.createElement(
      import_Menu.MenuItem,
      {
        icon: /* @__PURE__ */ import_react.default.createElement(Info, null),
        trailing: unseen ? /* @__PURE__ */ import_react.default.createElement(import_Badge.Badge, { status: "release.new", size: "sm", "aria-hidden": "true" }) : null,
        "aria-describedby": unseen ? descId : void 0,
        onSelect: pick(onWhatsNew)
      },
      "What's new"
    ), /* @__PURE__ */ import_react.default.createElement(import_Menu.MenuSeparator, null), /* @__PURE__ */ import_react.default.createElement(import_Menu.MenuItem, { icon: /* @__PURE__ */ import_react.default.createElement(LogOutGlyph, null), destructive: true, onSelect: pick(onLogout) }, "Log Out"))), unseen && /* @__PURE__ */ import_react.default.createElement("span", { id: descId, className: "gt-visually-hidden" }, "New release notes"));
  }

  // ../project/components/navigation/HeaderActions.jsx
  var import_react2 = __toESM(require_react());
  function HeaderActions({ children, className = "", ...rest }) {
    return /* @__PURE__ */ import_react2.default.createElement("div", { className: ["gt-header-actions", className].filter(Boolean).join(" "), ...rest }, children);
  }

  // ../project/components/display/PersonLink.jsx
  var import_react3 = __toESM(require_react());
  var import_Popover2 = __toESM(require_Popover());
  var import_Avatar2 = __toESM(require_Avatar());
  var import_Badge2 = __toESM(require_Badge());
  var ArrowRight = () => /* @__PURE__ */ import_react3.default.createElement("svg", { width: "14", height: "14", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true" }, /* @__PURE__ */ import_react3.default.createElement("path", { d: "M5 12h14" }), /* @__PURE__ */ import_react3.default.createElement("path", { d: "m12 5 7 7-7 7" }));
  var OPEN_DELAY_MS = 150;
  var CLOSE_DELAY_MS = 300;
  function projectRoleLabel(role) {
    if (!role) return null;
    const key = String(role).trim().toLowerCase().replace(/\s+/g, "_");
    return (import_Badge2.PROJECT_ROLES[key] || [null, null])[1];
  }
  function PersonHoverCard({ person, roleLine, teamLine, href, onNavigate, className = "" }) {
    const to = href || `/app/people/${person.id}`;
    return /* @__PURE__ */ import_react3.default.createElement("div", { className: ["gt-person-card", className].filter(Boolean).join(" ") }, /* @__PURE__ */ import_react3.default.createElement("div", { className: "gt-person-card__top" }, /* @__PURE__ */ import_react3.default.createElement(import_Avatar2.Avatar, { name: person.name, src: person.image_url || void 0, size: "lg", decorative: true }), /* @__PURE__ */ import_react3.default.createElement("div", { className: "gt-person-card__text" }, /* @__PURE__ */ import_react3.default.createElement("p", { className: "gt-person-card__name" }, person.name), roleLine && /* @__PURE__ */ import_react3.default.createElement("p", { className: "gt-person-card__line" }, roleLine), teamLine && /* @__PURE__ */ import_react3.default.createElement("p", { className: "gt-person-card__line" }, teamLine))), /* @__PURE__ */ import_react3.default.createElement("a", { className: "gt-person-card__view", href: to, onClick: (e) => onNavigate && onNavigate(to, e) }, "View profile", /* @__PURE__ */ import_react3.default.createElement(ArrowRight, null)));
  }
  function PersonLink({ person, href, card, variant = "plain", children, onNavigate, className = "", ...rest }) {
    const to = href || `/app/people/${person.id}`;
    const [open, setOpen] = import_react3.default.useState(false);
    const openTimer = import_react3.default.useRef();
    const closeTimer = import_react3.default.useRef();
    import_react3.default.useEffect(() => () => {
      window.clearTimeout(openTimer.current);
      window.clearTimeout(closeTimer.current);
    }, []);
    const enter = (e) => {
      if (!card || e.pointerType === "touch") return;
      window.clearTimeout(closeTimer.current);
      if (!open) {
        window.clearTimeout(openTimer.current);
        openTimer.current = window.setTimeout(() => setOpen(true), OPEN_DELAY_MS);
      }
    };
    const leave = () => {
      window.clearTimeout(openTimer.current);
      window.clearTimeout(closeTimer.current);
      closeTimer.current = window.setTimeout(() => setOpen(false), CLOSE_DELAY_MS);
    };
    const close = import_react3.default.useCallback(() => setOpen(false), []);
    const link = /* @__PURE__ */ import_react3.default.createElement(
      "a",
      {
        className: ["gt-person-link", `gt-person-link--${variant}`, className].filter(Boolean).join(" "),
        href: to,
        onClick: (e) => {
          setOpen(false);
          if (onNavigate) onNavigate(to, e);
        },
        ...rest
      },
      children || person.name
    );
    if (!card) return link;
    return /* @__PURE__ */ import_react3.default.createElement("span", { className: "gt-person-link-wrap", onPointerEnter: enter, onPointerLeave: leave }, /* @__PURE__ */ import_react3.default.createElement(import_Popover2.Popover, { open, onClose: close, placement: "bottom", align: "start", size: "sm", className: "gt-person-link__popover", anchor: link }, /* @__PURE__ */ import_react3.default.createElement(PersonHoverCard, { person, roleLine: card.roleLine, teamLine: card.teamLine, href: to, onNavigate })));
  }

  // ../project/components/notifications/NotificationsModel.jsx
  var NOTIFICATION_WINDOW_DAYS = 30;
  var NOTIFICATION_UNREAD_CAP = 9;
  var DAY_MS = 864e5;
  var NOTIFICATION_KINDS = {
    message: { label: "Message", icon: "message", tone: "message", opens: "The conversation" },
    mention: { label: "Mention", icon: "mention", tone: "message", opens: "The card on the team’s board" },
    join_request: { label: "Join request", icon: "userPlus", tone: "team", opens: "Home, with its join requests open" },
    join_request_unreviewed: { label: "Join request to review", icon: "userSearch", tone: "attention", opens: "The team’s page" },
    join_rejected: { label: "Join request declined", icon: "userX", tone: "team", opens: "Home, with its join requests open" },
    project_created: { label: "New team", icon: "folderPlus", tone: "team", opens: "The team’s page" },
    member_removed: { label: "Teammate left", icon: "userMinus", tone: "team", opens: "The team’s page" },
    document_finalized: { label: "Document handed in", icon: "fileCheck", tone: "document", opens: "The document" },
    upload_roster: { label: "Roster missing", icon: "roster", tone: "attention", opens: "The class’s Roster page" },
    email_undeliverable: { label: "Email not delivered", icon: "mailX", tone: "attention", opens: "The class’s Roster page" },
    complete_profile: { label: "Profile", icon: "userPen", tone: "neutral", opens: "Settings" },
    late_window_opened: { label: "Late window", icon: "lateWindow", tone: "deadline", opens: "The class’s Assignments page" }
  };
  var NOTIFICATION_TYPES = Object.keys(NOTIFICATION_KINDS);
  var FALLBACK_KIND = { label: "Notification", icon: "bell", tone: "neutral", opens: "Nothing" };
  function kindOf(type) {
    return NOTIFICATION_KINDS[type] || FALLBACK_KIND;
  }
  var isUnread = (n) => !n.read_at;
  function formatCount(count, cap = NOTIFICATION_UNREAD_CAP) {
    return count > cap ? `${cap}+` : String(count);
  }
  function bellLabel(unreadCount) {
    return unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications";
  }
  function announcement(previous, next) {
    if (previous == null || next <= previous) return null;
    const added = next - previous;
    return added === 1 ? "1 new notification" : `${added} new notifications`;
  }
  var fmtCache = {};
  function fmt(timeZone, opts) {
    const key = `${timeZone || ""}|${JSON.stringify(opts)}`;
    if (!fmtCache[key]) fmtCache[key] = new Intl.DateTimeFormat("en-US", { ...opts, ...timeZone ? { timeZone } : {} });
    return fmtCache[key];
  }
  function localDay(iso, timeZone) {
    const parts = fmt(timeZone, { year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(iso));
    const get = (t) => parts.find((p) => p.type === t).value;
    return `${get("year")}-${get("month")}-${get("day")}`;
  }
  function dayNumber(day) {
    const [y, m, d] = day.split("-").map(Number);
    return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
  }
  function formatWhen(iso, now, timeZone) {
    const t = new Date(iso).getTime();
    const n = new Date(now).getTime();
    const diff = Math.max(0, n - t);
    if (diff < 6e4) return "Just now";
    if (diff < 36e5) return `${Math.floor(diff / 6e4)} min ago`;
    if (diff < DAY_MS) return `${Math.floor(diff / 36e5)} h ago`;
    const sameYear = localDay(iso, timeZone).slice(0, 4) === localDay(now, timeZone).slice(0, 4);
    return fmt(timeZone, sameYear ? { month: "short", day: "numeric" } : { month: "short", day: "numeric", year: "numeric" }).format(new Date(iso));
  }
  function formatFull(iso, timeZone) {
    return fmt(timeZone, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
  }
  function dayBucket(iso, now, timeZone) {
    const d = dayNumber(localDay(now, timeZone)) - dayNumber(localDay(iso, timeZone));
    if (d <= 0) return "today";
    if (d === 1) return "yesterday";
    return "earlier";
  }
  var DAY_BUCKET_LABELS = { today: "Today", yesterday: "Yesterday", earlier: "Earlier" };
  function withinWindow(list, now, days = NOTIFICATION_WINDOW_DAYS) {
    const floor = new Date(now).getTime() - days * DAY_MS;
    return list.filter((n) => new Date(n.created_at).getTime() >= floor).sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }
  function actorName(n) {
    if (n.actor && n.actor.name) return n.actor.name;
    const m = /^New message from (.+)$/.exec(n.title || "");
    return m ? m[1] : null;
  }
  function joinNames(names) {
    const list = names.filter(Boolean);
    if (list.length <= 1) return list[0] || "Someone";
    if (list.length === 2) return `${list[0]} and ${list[1]}`;
    const rest = list.length - 2;
    return `${list[0]}, ${list[1]} and ${rest} other${rest === 1 ? "" : "s"}`;
  }
  function whereOf(n) {
    if (n.type === "complete_profile") return "Your account";
    if (n.conversation && n.conversation.kind === "direct") return "Direct message";
    const team = n.team ? n.team.name : n.conversation && n.conversation.kind !== "class" ? n.conversation.name : null;
    const channel = n.conversation && n.conversation.kind === "class" ? n.conversation.name : null;
    return [n.class ? n.class.name : null, team || channel].filter(Boolean).join(" · ");
  }
  function routeFor(n) {
    const id = n.entity_id;
    switch (n.type) {
      case "message":
        return id ? { path: `/app/messages/${id}` } : null;
      case "mention":
        return n.team ? { path: `/app/projects/${n.team.id}/board`, state: { openCard: id } } : null;
      case "join_request":
      case "join_rejected":
        return { path: "/app/home", state: { openRequests: true } };
      case "join_request_unreviewed":
      case "project_created":
      case "member_removed":
        return id ? { path: `/app/projects/${id}` } : null;
      case "document_finalized":
        return id ? { path: `/app/documents/${id}` } : null;
      case "upload_roster":
      case "email_undeliverable":
        return { path: "/app/roster", classId: id };
      case "late_window_opened":
        return { path: "/app/assignments", classId: id };
      case "complete_profile":
        return { settings: "profile" };
      default:
        return null;
    }
  }
  function entryOf(items, timeZone) {
    const latest = items[0];
    const unreadIds = items.filter(isUnread).map((n) => n.id);
    const base = {
      key: items.length > 1 ? `group:${latest.entity_id}:${localDay(latest.created_at, timeZone)}` : latest.id,
      type: latest.type,
      items,
      latest,
      ids: items.map((n) => n.id),
      unreadIds,
      unread: unreadIds.length > 0,
      count: items.length,
      created_at: latest.created_at,
      where: whereOf(latest),
      route: routeFor(latest)
    };
    if (items.length === 1) return { ...base, grouped: false, title: latest.title, body: latest.body };
    const names = [];
    items.forEach((n) => {
      const a = actorName(n);
      if (a && !names.includes(a)) names.push(a);
    });
    const latestActor = actorName(latest);
    return {
      ...base,
      grouped: true,
      actors: names,
      title: `${items.length} messages from ${joinNames(names)}`,
      body: latestActor ? `${latestActor}: ${latest.body}` : latest.body
    };
  }
  function groupNotifications(list, { timeZone, group = true } = {}) {
    const sorted = [...list].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    const groups = /* @__PURE__ */ new Map();
    const order = [];
    sorted.forEach((n) => {
      const key = group && n.type === "message" && n.entity_id ? `m:${n.entity_id}:${localDay(n.created_at, timeZone)}` : `n:${n.id}`;
      if (!groups.has(key)) {
        groups.set(key, []);
        order.push(key);
      }
      groups.get(key).push(n);
    });
    return order.map((k) => entryOf(groups.get(k), timeZone));
  }
  function entriesFor(list, view, { now, timeZone, group = true } = {}) {
    const inWindow = withinWindow(list, now);
    const source = view === "unread" ? inWindow.filter(isUnread) : inWindow;
    return groupNotifications(source, { timeZone, group });
  }
  function unreadCountOf(list) {
    return list.filter(isUnread).length;
  }
  var NotificationsModel = {
    NOTIFICATION_KINDS,
    NOTIFICATION_TYPES,
    NOTIFICATION_WINDOW_DAYS,
    NOTIFICATION_UNREAD_CAP,
    DAY_BUCKET_LABELS,
    kindOf,
    isUnread,
    formatCount,
    bellLabel,
    announcement,
    localDay,
    formatWhen,
    formatFull,
    dayBucket,
    withinWindow,
    actorName,
    joinNames,
    whereOf,
    routeFor,
    groupNotifications,
    entriesFor,
    unreadCountOf
  };

  // ../project/components/notifications/NotificationItem.jsx
  var import_react4 = __toESM(require_react());
  var import_IconButton = __toESM(require_IconButton());
  var import_NewDot2 = __toESM(require_NewDot());
  var G = ({ size = 16, children }) => /* @__PURE__ */ import_react4.default.createElement("svg", { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true" }, children);
  var KIND_GLYPHS = {
    message: /* @__PURE__ */ import_react4.default.createElement(import_react4.default.Fragment, null, /* @__PURE__ */ import_react4.default.createElement("path", { d: "M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z" }), /* @__PURE__ */ import_react4.default.createElement("path", { d: "M7 11h10" }), /* @__PURE__ */ import_react4.default.createElement("path", { d: "M7 15h6" }), /* @__PURE__ */ import_react4.default.createElement("path", { d: "M7 7h8" })),
    // MessageSquareText
    mention: /* @__PURE__ */ import_react4.default.createElement(import_react4.default.Fragment, null, /* @__PURE__ */ import_react4.default.createElement("circle", { cx: "12", cy: "12", r: "4" }), /* @__PURE__ */ import_react4.default.createElement("path", { d: "M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8" })),
    // AtSign
    userPlus: /* @__PURE__ */ import_react4.default.createElement(import_react4.default.Fragment, null, /* @__PURE__ */ import_react4.default.createElement("path", { d: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" }), /* @__PURE__ */ import_react4.default.createElement("circle", { cx: "9", cy: "7", r: "4" }), /* @__PURE__ */ import_react4.default.createElement("path", { d: "M19 8v6" }), /* @__PURE__ */ import_react4.default.createElement("path", { d: "M22 11h-6" })),
    // UserPlus
    userSearch: /* @__PURE__ */ import_react4.default.createElement(import_react4.default.Fragment, null, /* @__PURE__ */ import_react4.default.createElement("circle", { cx: "10", cy: "8", r: "5" }), /* @__PURE__ */ import_react4.default.createElement("path", { d: "M2 21a8 8 0 0 1 10.434-7.62" }), /* @__PURE__ */ import_react4.default.createElement("circle", { cx: "18", cy: "18", r: "3" }), /* @__PURE__ */ import_react4.default.createElement("path", { d: "m22 22-1.9-1.9" })),
    // UserRoundSearch
    userX: /* @__PURE__ */ import_react4.default.createElement(import_react4.default.Fragment, null, /* @__PURE__ */ import_react4.default.createElement("path", { d: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" }), /* @__PURE__ */ import_react4.default.createElement("circle", { cx: "9", cy: "7", r: "4" }), /* @__PURE__ */ import_react4.default.createElement("path", { d: "m17 8 5 5" }), /* @__PURE__ */ import_react4.default.createElement("path", { d: "m22 8-5 5" })),
    // UserX
    folderPlus: /* @__PURE__ */ import_react4.default.createElement(import_react4.default.Fragment, null, /* @__PURE__ */ import_react4.default.createElement("path", { d: "M12 10v6" }), /* @__PURE__ */ import_react4.default.createElement("path", { d: "M9 13h6" }), /* @__PURE__ */ import_react4.default.createElement("path", { d: "M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" })),
    // FolderPlus
    userMinus: /* @__PURE__ */ import_react4.default.createElement(import_react4.default.Fragment, null, /* @__PURE__ */ import_react4.default.createElement("path", { d: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" }), /* @__PURE__ */ import_react4.default.createElement("circle", { cx: "9", cy: "7", r: "4" }), /* @__PURE__ */ import_react4.default.createElement("path", { d: "M22 11h-6" })),
    // UserMinus
    fileCheck: /* @__PURE__ */ import_react4.default.createElement(import_react4.default.Fragment, null, /* @__PURE__ */ import_react4.default.createElement("path", { d: "M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" }), /* @__PURE__ */ import_react4.default.createElement("path", { d: "M14 2v5a1 1 0 0 0 1 1h5" }), /* @__PURE__ */ import_react4.default.createElement("path", { d: "m9 15 2 2 4-4" })),
    // FileCheck
    roster: /* @__PURE__ */ import_react4.default.createElement(import_react4.default.Fragment, null, /* @__PURE__ */ import_react4.default.createElement("rect", { width: "8", height: "4", x: "8", y: "2", rx: "1", ry: "1" }), /* @__PURE__ */ import_react4.default.createElement("path", { d: "M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" }), /* @__PURE__ */ import_react4.default.createElement("path", { d: "M12 11h4" }), /* @__PURE__ */ import_react4.default.createElement("path", { d: "M12 16h4" }), /* @__PURE__ */ import_react4.default.createElement("path", { d: "M8 11h.01" }), /* @__PURE__ */ import_react4.default.createElement("path", { d: "M8 16h.01" })),
    // ClipboardList
    mailX: /* @__PURE__ */ import_react4.default.createElement(import_react4.default.Fragment, null, /* @__PURE__ */ import_react4.default.createElement("path", { d: "M22 12.532V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h8.792" }), /* @__PURE__ */ import_react4.default.createElement("path", { d: "m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7" }), /* @__PURE__ */ import_react4.default.createElement("path", { d: "m16.5 16.5 5 5" }), /* @__PURE__ */ import_react4.default.createElement("path", { d: "m21.5 16.5-5 5" })),
    // MailX
    userPen: /* @__PURE__ */ import_react4.default.createElement(import_react4.default.Fragment, null, /* @__PURE__ */ import_react4.default.createElement("path", { d: "M11.5 15H7a4 4 0 0 0-4 4v2" }), /* @__PURE__ */ import_react4.default.createElement("path", { d: "M21.378 16.626a1 1 0 0 0-3.004-3.004l-4.01 4.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506z" }), /* @__PURE__ */ import_react4.default.createElement("circle", { cx: "10", cy: "7", r: "4" })),
    // UserPen
    lateWindow: /* @__PURE__ */ import_react4.default.createElement(import_react4.default.Fragment, null, /* @__PURE__ */ import_react4.default.createElement("path", { d: "M16 2v3" }), /* @__PURE__ */ import_react4.default.createElement("path", { d: "M17 15.5v1.7l1 .625" }), /* @__PURE__ */ import_react4.default.createElement("path", { d: "M21 8.936V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3.935" }), /* @__PURE__ */ import_react4.default.createElement("path", { d: "M3 9h9.873" }), /* @__PURE__ */ import_react4.default.createElement("path", { d: "M8 2v3" }), /* @__PURE__ */ import_react4.default.createElement("circle", { cx: "17", cy: "17", r: "5" })),
    // CalendarClock
    bell: /* @__PURE__ */ import_react4.default.createElement(import_react4.default.Fragment, null, /* @__PURE__ */ import_react4.default.createElement("path", { d: "M10.268 21a2 2 0 0 0 3.464 0" }), /* @__PURE__ */ import_react4.default.createElement("path", { d: "M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326" }))
    // Bell
  };
  var CheckGlyph = () => /* @__PURE__ */ import_react4.default.createElement(G, null, /* @__PURE__ */ import_react4.default.createElement("path", { d: "M20 6 9 17l-5-5" }));
  function NotificationIcon({ type, size = "md", className = "" }) {
    const kind = kindOf(type);
    return /* @__PURE__ */ import_react4.default.createElement("span", { className: ["gt-notif-kind", `gt-notif-kind--${kind.tone}`, size === "sm" ? "gt-notif-kind--sm" : "", className].filter(Boolean).join(" "), "aria-hidden": "true" }, /* @__PURE__ */ import_react4.default.createElement(G, { size: size === "sm" ? 14 : 16 }, KIND_GLYPHS[kind.icon] || KIND_GLYPHS.bell));
  }
  function NotificationItem({
    entry,
    now,
    timeZone,
    active = false,
    index,
    onOpen,
    onMarkRead,
    onKeyDown,
    className = ""
  }) {
    const id = import_react4.default.useId();
    const kind = kindOf(entry.type);
    const when = formatWhen(entry.created_at, now, timeZone);
    const cls = [
      "gt-notif",
      entry.unread ? "gt-notif--unread" : "gt-notif--read",
      entry.grouped ? "gt-notif--group" : "",
      className
    ].filter(Boolean).join(" ");
    return /* @__PURE__ */ import_react4.default.createElement("li", { className: cls, "data-row": index }, entry.unread && /* @__PURE__ */ import_react4.default.createElement(import_NewDot2.NewDot, { className: "gt-notif__dot" }), /* @__PURE__ */ import_react4.default.createElement(
      "button",
      {
        type: "button",
        className: "gt-notif__main",
        tabIndex: active ? 0 : -1,
        "aria-labelledby": `${id}-t`,
        "aria-describedby": `${id}-b ${id}-m`,
        onClick: () => onOpen && onOpen(entry),
        onKeyDown
      },
      /* @__PURE__ */ import_react4.default.createElement(NotificationIcon, { type: entry.type }),
      /* @__PURE__ */ import_react4.default.createElement("span", { className: "gt-notif__text" }, /* @__PURE__ */ import_react4.default.createElement("span", { className: "gt-notif__title", id: `${id}-t` }, /* @__PURE__ */ import_react4.default.createElement("span", { className: "gt-visually-hidden" }, kind.label, entry.unread ? ", unread" : "", entry.grouped ? `, ${entry.count} messages` : "", ": "), entry.title), entry.body && /* @__PURE__ */ import_react4.default.createElement("span", { className: "gt-notif__body", id: `${id}-b` }, entry.body), /* @__PURE__ */ import_react4.default.createElement("span", { className: "gt-notif__meta", id: `${id}-m` }, entry.where && /* @__PURE__ */ import_react4.default.createElement("span", { className: "gt-notif__where" }, entry.where), entry.where && /* @__PURE__ */ import_react4.default.createElement("span", { className: "gt-notif__sep", "aria-hidden": "true" }, "·"), /* @__PURE__ */ import_react4.default.createElement("time", { className: "gt-notif__time", dateTime: entry.created_at, title: formatFull(entry.created_at, timeZone) }, when)))
    ), entry.unread && /* @__PURE__ */ import_react4.default.createElement("span", { className: "gt-notif__actions" }, /* @__PURE__ */ import_react4.default.createElement(
      import_IconButton.IconButton,
      {
        size: "sm",
        ariaLabel: entry.grouped ? `Mark ${entry.count} messages read` : "Mark read",
        tooltip: "Mark read",
        tooltipSide: "left",
        tabIndex: active ? 0 : -1,
        onClick: () => onMarkRead && onMarkRead(entry),
        onKeyDown
      },
      /* @__PURE__ */ import_react4.default.createElement(CheckGlyph, null)
    )));
  }

  // ../project/components/notifications/NotificationsPanel.jsx
  var import_react5 = __toESM(require_react());
  var import_Button = __toESM(require_Button());
  var import_SegmentedControl = __toESM(require_SegmentedControl());
  var import_EmptyState = __toESM(require_EmptyState());
  var G2 = ({ size = 16, children }) => /* @__PURE__ */ import_react5.default.createElement("svg", { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true" }, children);
  var CheckCheck = ({ size = 16 }) => /* @__PURE__ */ import_react5.default.createElement(G2, { size }, /* @__PURE__ */ import_react5.default.createElement("path", { d: "M18 6 7 17l-5-5" }), /* @__PURE__ */ import_react5.default.createElement("path", { d: "m22 10-7.5 7.5L13 16" }));
  var BellGlyph = ({ size = 16 }) => /* @__PURE__ */ import_react5.default.createElement(G2, { size }, /* @__PURE__ */ import_react5.default.createElement("path", { d: "M10.268 21a2 2 0 0 0 3.464 0" }), /* @__PURE__ */ import_react5.default.createElement("path", { d: "M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326" }));
  var Gear2 = () => /* @__PURE__ */ import_react5.default.createElement(G2, null, /* @__PURE__ */ import_react5.default.createElement("path", { d: "M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915" }), /* @__PURE__ */ import_react5.default.createElement("circle", { cx: "12", cy: "12", r: "3" }));
  function sectionsOf(entries, now, timeZone) {
    const out = [];
    entries.forEach((entry, index) => {
      const bucket = dayBucket(entry.created_at, now, timeZone);
      if (!out.length || out[out.length - 1].bucket !== bucket) out.push({ bucket, rows: [] });
      out[out.length - 1].rows.push({ entry, index });
    });
    return out;
  }
  function NotificationsPanel({
    notifications = [],
    status = "ready",
    view: viewProp,
    defaultView = "unread",
    onViewChange,
    now,
    timeZone,
    group = true,
    onOpen,
    onMarkRead,
    onMarkAllRead,
    onRetry,
    onSettings,
    autoFocus = false,
    headingId: headingIdProp,
    className = ""
  }) {
    const ownId = import_react5.default.useId();
    const headingId = headingIdProp || `${ownId}-h`;
    const [viewState, setViewState] = import_react5.default.useState(defaultView);
    const view = viewProp || viewState;
    const setView = (v) => {
      if (v === view) return;
      saveScroll();
      if (!viewProp) setViewState(v);
      if (onViewChange) onViewChange(v);
    };
    const ready = status === "ready";
    const entries = import_react5.default.useMemo(() => ({
      unread: entriesFor(notifications, "unread", { now, timeZone, group }),
      all: entriesFor(notifications, "all", { now, timeZone, group })
    }), [notifications, now, timeZone, group]);
    const list = entries[view];
    const unreadCount = entries.all.reduce((sum, e) => sum + e.unreadIds.length, 0);
    const rootRef = import_react5.default.useRef(null);
    const scrollRef = import_react5.default.useRef(null);
    const scrollTops = import_react5.default.useRef({ unread: 0, all: 0 });
    const [active, setActive] = import_react5.default.useState({ unread: 0, all: 0 });
    const [pending, setPending] = import_react5.default.useState(null);
    const activeIndex = Math.min(active[view] || 0, Math.max(0, list.length - 1));
    function saveScroll() {
      if (scrollRef.current) scrollTops.current[view] = scrollRef.current.scrollTop;
    }
    import_react5.default.useLayoutEffect(() => {
      if (scrollRef.current) scrollRef.current.scrollTop = scrollTops.current[view] || 0;
    }, [view]);
    const rowButton = (i) => rootRef.current && rootRef.current.querySelector(`[data-row="${i}"] .gt-notif__main`);
    const focusViews = () => {
      const el = rootRef.current && rootRef.current.querySelector('.gt-notifications__views [role="radio"][tabindex="0"]');
      if (el) el.focus();
    };
    const focusRow = (i) => {
      if (!list.length) {
        focusViews();
        return;
      }
      const n = Math.max(0, Math.min(list.length - 1, i));
      setActive((a) => ({ ...a, [view]: n }));
      const el = rowButton(n);
      if (el) el.focus();
    };
    import_react5.default.useEffect(() => {
      if (!autoFocus) return;
      const el = list.length && ready ? rowButton(0) : null;
      if (el) el.focus();
      else focusViews();
    }, []);
    import_react5.default.useEffect(() => {
      if (!pending) return;
      if (pending === "views") {
        setPending(null);
        focusViews();
        return;
      }
      const rows = entries[pending.view];
      if (rows.some((e) => e.key === pending.key && e.unread)) return;
      setPending(null);
      if (pending.view !== view) return;
      if (!rows.length) {
        focusViews();
        return;
      }
      const n = Math.max(0, Math.min(rows.length - 1, pending.index));
      setActive((a) => ({ ...a, [view]: n }));
      const el = rowButton(n);
      if (el) el.focus();
    });
    const onRowKeyDown = (e) => {
      const li = e.currentTarget.closest("[data-row]");
      if (!li) return;
      const i = Number(li.getAttribute("data-row"));
      let next = null;
      if (e.key === "ArrowDown") next = i + 1;
      else if (e.key === "ArrowUp") next = i - 1;
      else if (e.key === "Home") next = 0;
      else if (e.key === "End") next = list.length - 1;
      if (next === null) return;
      e.preventDefault();
      focusRow(next);
    };
    const onListFocus = (e) => {
      const li = e.target.closest && e.target.closest("[data-row]");
      if (li) {
        const i = Number(li.getAttribute("data-row"));
        setActive((a) => a[view] === i ? a : { ...a, [view]: i });
      }
    };
    const markRead = (entry) => {
      const index = list.findIndex((e) => e.key === entry.key);
      setPending({ view, key: entry.key, index: view === "unread" ? index : index + 1 });
      if (onMarkRead) onMarkRead(entry);
    };
    const markAllRead = () => {
      setPending("views");
      if (onMarkAllRead) onMarkAllRead();
    };
    let body;
    if (status === "loading") {
      body = /* @__PURE__ */ import_react5.default.createElement("div", { className: "gt-notifications__loading", "aria-busy": "true" }, /* @__PURE__ */ import_react5.default.createElement("span", { className: "gt-visually-hidden", role: "status" }, "Loading notifications"), [0, 1, 2, 3].map((i) => /* @__PURE__ */ import_react5.default.createElement("div", { key: i, className: "gt-notifications__ghost" }, /* @__PURE__ */ import_react5.default.createElement(import_EmptyState.Skeleton, { width: 32, height: 32, radius: 7 }), /* @__PURE__ */ import_react5.default.createElement("div", { className: "gt-notifications__ghost-lines" }, /* @__PURE__ */ import_react5.default.createElement(import_EmptyState.Skeleton, { width: i % 2 ? "58%" : "72%", height: 13 }), /* @__PURE__ */ import_react5.default.createElement(import_EmptyState.Skeleton, { width: i % 2 ? "86%" : "92%", height: 11 }), /* @__PURE__ */ import_react5.default.createElement(import_EmptyState.Skeleton, { width: 96, height: 10 })))));
    } else if (status === "failed") {
      body = /* @__PURE__ */ import_react5.default.createElement("div", { className: "gt-notifications__state" }, /* @__PURE__ */ import_react5.default.createElement(import_EmptyState.EmptyState, { variant: "error", titleAs: "h3", title: "Notifications didn’t load.", description: "Check your connection, then try again.", onRetry }));
    } else if (!list.length) {
      body = view === "unread" ? /* @__PURE__ */ import_react5.default.createElement("div", { className: "gt-notifications__state" }, /* @__PURE__ */ import_react5.default.createElement(
        import_EmptyState.EmptyState,
        {
          variant: "card",
          titleAs: "h3",
          icon: /* @__PURE__ */ import_react5.default.createElement(CheckCheck, { size: 18 }),
          title: "You’re all caught up",
          description: `Read notifications stay in All for ${NOTIFICATION_WINDOW_DAYS} days.`,
          action: entries.all.length ? /* @__PURE__ */ import_react5.default.createElement(import_Button.Button, { variant: "outline", size: "sm", onClick: () => setView("all") }, "Show all") : null
        }
      )) : /* @__PURE__ */ import_react5.default.createElement("div", { className: "gt-notifications__state" }, /* @__PURE__ */ import_react5.default.createElement(
        import_EmptyState.EmptyState,
        {
          variant: "card",
          titleAs: "h3",
          icon: /* @__PURE__ */ import_react5.default.createElement(BellGlyph, { size: 18 }),
          title: `Nothing in the last ${NOTIFICATION_WINDOW_DAYS} days`,
          description: "Messages, join requests and class notices show up here."
        }
      ));
    } else {
      body = sectionsOf(list, now, timeZone).map((section) => {
        const dayId = `${ownId}-${view}-${section.bucket}`;
        return /* @__PURE__ */ import_react5.default.createElement("div", { key: section.bucket, className: "gt-notifications__section" }, /* @__PURE__ */ import_react5.default.createElement("h3", { className: "gt-notifications__day", id: dayId }, DAY_BUCKET_LABELS[section.bucket]), /* @__PURE__ */ import_react5.default.createElement("ul", { className: "gt-notifications__list", "aria-labelledby": dayId }, section.rows.map(({ entry, index }) => /* @__PURE__ */ import_react5.default.createElement(
          NotificationItem,
          {
            key: entry.key,
            entry,
            index,
            now,
            timeZone,
            active: index === activeIndex,
            onOpen,
            onMarkRead: markRead,
            onKeyDown: onRowKeyDown
          }
        ))));
      });
    }
    return /* @__PURE__ */ import_react5.default.createElement("section", { ref: rootRef, className: ["gt-notifications", className].filter(Boolean).join(" "), "aria-labelledby": headingId }, /* @__PURE__ */ import_react5.default.createElement("div", { className: "gt-notifications__head" }, /* @__PURE__ */ import_react5.default.createElement("h2", { className: "gt-notifications__title", id: headingId }, "Notifications"), ready && unreadCount > 0 && /* @__PURE__ */ import_react5.default.createElement(import_Button.Button, { variant: "ghost", size: "sm", iconLeft: /* @__PURE__ */ import_react5.default.createElement(CheckCheck, null), onClick: markAllRead }, "Mark all read")), /* @__PURE__ */ import_react5.default.createElement("div", { className: "gt-notifications__views" }, /* @__PURE__ */ import_react5.default.createElement(
      import_SegmentedControl.SegmentedControl,
      {
        ariaLabel: "Show",
        size: "sm",
        fullWidth: true,
        value: view,
        onChange: setView,
        options: [
          { value: "unread", label: "Unread", count: ready && unreadCount > 0 ? unreadCount : void 0 },
          { value: "all", label: "All" }
        ]
      }
    )), /* @__PURE__ */ import_react5.default.createElement(
      "div",
      {
        ref: scrollRef,
        className: "gt-notifications__scroll",
        onFocus: onListFocus,
        onScroll: () => {
          scrollTops.current[view] = scrollRef.current.scrollTop;
        }
      },
      body
    ), /* @__PURE__ */ import_react5.default.createElement("div", { className: "gt-notifications__foot" }, /* @__PURE__ */ import_react5.default.createElement(import_Button.Button, { variant: "ghost", size: "sm", iconLeft: /* @__PURE__ */ import_react5.default.createElement(Gear2, null), onClick: onSettings }, "Notification settings"), view === "all" && ready && list.length > 0 && /* @__PURE__ */ import_react5.default.createElement("span", { className: "gt-notifications__window" }, "Last ", NOTIFICATION_WINDOW_DAYS, " days")));
  }

  // ../project/components/notifications/NotificationsBell.jsx
  var import_react6 = __toESM(require_react());
  var import_IconButton2 = __toESM(require_IconButton());
  var import_UnreadBadge = __toESM(require_UnreadBadge());
  var import_Popover3 = __toESM(require_Popover());
  var BellGlyph2 = () => /* @__PURE__ */ import_react6.default.createElement("svg", { width: "18", height: "18", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true" }, /* @__PURE__ */ import_react6.default.createElement("path", { d: "M10.268 21a2 2 0 0 0 3.464 0" }), /* @__PURE__ */ import_react6.default.createElement("path", { d: "M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326" }));
  function NotificationsBell({
    notifications = [],
    unreadCount: unreadProp,
    status = "ready",
    now,
    timeZone,
    group = true,
    onOpen,
    onMarkRead,
    onMarkAllRead,
    onRetry,
    onSettings,
    onOpenChange,
    defaultOpen = false,
    defaultView = "unread",
    className = ""
  }) {
    const [open, setOpenState] = import_react6.default.useState(defaultOpen);
    const setOpen = (v) => {
      setOpenState(v);
      if (onOpenChange) onOpenChange(v);
    };
    const wrapRef = import_react6.default.useRef(null);
    const panelId = import_react6.default.useId();
    const headingId = `${panelId}-h`;
    const unread = unreadProp != null ? unreadProp : unreadCountOf(withinWindow(notifications, now));
    const prev = import_react6.default.useRef(null);
    const [said, setSaid] = import_react6.default.useState("");
    import_react6.default.useEffect(() => {
      if (status !== "ready") return;
      const text = announcement(prev.current, unread);
      prev.current = unread;
      if (text) setSaid(text);
    }, [unread, status]);
    const bell = () => wrapRef.current && wrapRef.current.querySelector(".gt-notifications-bell__button");
    const close = () => {
      setOpen(false);
      const a = document.activeElement;
      if (!a || a === document.body || wrapRef.current && wrapRef.current.contains(a)) {
        const b = bell();
        if (b) b.focus();
      }
    };
    const onBlur = (e) => {
      if (open && wrapRef.current && e.relatedTarget && !wrapRef.current.contains(e.relatedTarget)) setOpen(false);
    };
    const openEntry = (entry) => {
      close();
      if (onOpen) onOpen(entry);
    };
    const settings = () => {
      close();
      if (onSettings) onSettings();
    };
    const trigger = /* @__PURE__ */ import_react6.default.createElement(
      import_IconButton2.IconButton,
      {
        variant: "raised",
        className: "gt-notifications-bell__button",
        ariaLabel: bellLabel(unread),
        tooltip: "Notifications",
        tooltipSide: "bottom",
        "aria-haspopup": "dialog",
        "aria-expanded": open,
        "aria-controls": open ? panelId : void 0,
        onClick: () => setOpen(!open)
      },
      /* @__PURE__ */ import_react6.default.createElement(BellGlyph2, null),
      /* @__PURE__ */ import_react6.default.createElement(import_UnreadBadge.UnreadBadge, { count: unread, max: NOTIFICATION_UNREAD_CAP, className: "gt-notifications-bell__count" })
    );
    return /* @__PURE__ */ import_react6.default.createElement("div", { className: ["gt-notifications-bell", open ? "gt-notifications-bell--open" : "", className].filter(Boolean).join(" "), ref: wrapRef, onBlur }, /* @__PURE__ */ import_react6.default.createElement(import_Popover3.Popover, { open, onClose: close, placement: "bottom", align: "end", padded: false, className: "gt-notifications-bell__popover", anchor: trigger }, /* @__PURE__ */ import_react6.default.createElement("div", { id: panelId, role: "dialog", "aria-labelledby": headingId }, /* @__PURE__ */ import_react6.default.createElement(
      NotificationsPanel,
      {
        notifications,
        status,
        now,
        timeZone,
        group,
        defaultView,
        headingId,
        autoFocus: true,
        onOpen: openEntry,
        onMarkRead,
        onMarkAllRead,
        onRetry,
        onSettings: settings
      }
    ))), /* @__PURE__ */ import_react6.default.createElement("span", { className: "gt-visually-hidden", role: "status", "aria-live": "polite" }, said));
  }

  // ../project/components/people/PeopleModel.jsx
  var CLASS_ROLE_LABELS = { student: "Student", ta: "TA", instructor: "Instructor" };
  var classRoleLabel = (role) => CLASS_ROLE_LABELS[role] || "Student";
  var profilePath = (userId) => `/app/people/${userId}`;
  var teamPath = (projectId) => `/app/projects/${projectId}`;
  function staffLinksFor(entry) {
    if (!entry.team) return [];
    const id = entry.team.project_id;
    return [
      { key: "board", label: "Team board", detail: entry.team.name, path: `/app/projects/${id}/board` },
      { key: "documents", label: "Documents", detail: "Reports and test plans", path: `/app/projects/${id}`, state: { tab: "documents" } },
      { key: "tsrs", label: "TSRs", detail: "Peer reviews by and about them", path: "/app/ta-review", state: { projectId: id } },
      { key: "attendance", label: "Attendance", detail: "TA meetings", path: "/app/ta-meetings", state: { projectId: id } }
    ];
  }
  function handleOf(value, host) {
    if (!value) return null;
    const v = String(value).trim().replace(/^https?:\/\//i, "").replace(/^www\./i, "");
    const stripped = v.toLowerCase().startsWith(host) ? v.slice(host.length) : v;
    return stripped.replace(/^\/+|\/+$/g, "") || null;
  }
  function githubLink(value) {
    const h = handleOf(value, "github.com");
    return h ? { href: `https://github.com/${h}`, label: `github.com/${h}` } : null;
  }
  function linkedinLink(value) {
    let h = handleOf(value, "linkedin.com");
    if (!h) return null;
    h = h.replace(/^in\//i, "");
    return { href: `https://www.linkedin.com/in/${h}`, label: `linkedin.com/in/${h}` };
  }
  function orderShared(shared = [], currentClassId) {
    const first = shared.filter((s) => s.class_id === currentClassId);
    return [...first, ...shared.filter((s) => s.class_id !== currentClassId)];
  }
  function staffGroups(profile) {
    if (!profile || !profile.staff_links || profile.is_self) return [];
    return (profile.shared || []).filter((s) => (s.viewer_role === "ta" || s.viewer_role === "instructor") && s.role === "student" && s.team).map((s) => ({ entry: s, links: staffLinksFor(s) }));
  }
  function isSparse(person) {
    return !person.image_url && !person.school && !person.github && !person.linkedin;
  }
  function cardLines(entry, projectRoleLabel2) {
    if (!entry) return {};
    const role = `${classRoleLabel(entry.role)} · ${entry.class_name}`;
    const team = entry.team ? [entry.team.name, projectRoleLabel2 ? projectRoleLabel2(entry.team.project_role) : null].filter(Boolean).join(" · ") : null;
    return { roleLine: role, teamLine: team };
  }
  var PeopleModel = {
    CLASS_ROLE_LABELS,
    classRoleLabel,
    profilePath,
    teamPath,
    staffLinksFor,
    githubLink,
    linkedinLink,
    orderShared,
    staffGroups,
    isSparse,
    cardLines
  };

  // ../project/components/people/ProfileHeader.jsx
  var import_react7 = __toESM(require_react());
  var import_Avatar3 = __toESM(require_Avatar());
  var import_Tag = __toESM(require_Tag());
  var import_Button2 = __toESM(require_Button());
  var G3 = ({ size = 16, children }) => /* @__PURE__ */ import_react7.default.createElement("svg", { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true" }, children);
  var SchoolGlyph = () => /* @__PURE__ */ import_react7.default.createElement(G3, null, /* @__PURE__ */ import_react7.default.createElement("path", { d: "M14 21v-3a2 2 0 0 0-4 0v3" }), /* @__PURE__ */ import_react7.default.createElement("path", { d: "M18 4.933V21" }), /* @__PURE__ */ import_react7.default.createElement("path", { d: "m4 6 7.106-3.79a2 2 0 0 1 1.788 0L20 6" }), /* @__PURE__ */ import_react7.default.createElement("path", { d: "m6 11-3.52 2.147a1 1 0 0 0-.48.854V19a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5a1 1 0 0 0-.48-.853L18 11" }), /* @__PURE__ */ import_react7.default.createElement("path", { d: "M6 4.933V21" }), /* @__PURE__ */ import_react7.default.createElement("circle", { cx: "12", cy: "9", r: "2" }));
  var MailGlyph = () => /* @__PURE__ */ import_react7.default.createElement(G3, null, /* @__PURE__ */ import_react7.default.createElement("path", { d: "m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7" }), /* @__PURE__ */ import_react7.default.createElement("rect", { x: "2", y: "4", width: "20", height: "16", rx: "2" }));
  var GithubGlyph = () => /* @__PURE__ */ import_react7.default.createElement(G3, null, /* @__PURE__ */ import_react7.default.createElement("path", { d: "M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4" }), /* @__PURE__ */ import_react7.default.createElement("path", { d: "M9 18c-4.51 2-5-2-7-2" }));
  var LinkedinGlyph = () => /* @__PURE__ */ import_react7.default.createElement(G3, null, /* @__PURE__ */ import_react7.default.createElement("path", { d: "M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z" }), /* @__PURE__ */ import_react7.default.createElement("rect", { width: "4", height: "12", x: "2", y: "9" }), /* @__PURE__ */ import_react7.default.createElement("circle", { cx: "4", cy: "4", r: "2" }));
  var UserPenGlyph = () => /* @__PURE__ */ import_react7.default.createElement(G3, null, /* @__PURE__ */ import_react7.default.createElement("path", { d: "M11.5 15H7a4 4 0 0 0-4 4v2" }), /* @__PURE__ */ import_react7.default.createElement("path", { d: "M21.378 16.626a1 1 0 0 0-3.004-3.004l-4.01 4.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506z" }), /* @__PURE__ */ import_react7.default.createElement("circle", { cx: "10", cy: "7", r: "4" }));
  var MessageGlyph = () => /* @__PURE__ */ import_react7.default.createElement(G3, null, /* @__PURE__ */ import_react7.default.createElement("path", { d: "M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719" }), /* @__PURE__ */ import_react7.default.createElement("path", { d: "M8 12h.01" }), /* @__PURE__ */ import_react7.default.createElement("path", { d: "M12 12h.01" }), /* @__PURE__ */ import_react7.default.createElement("path", { d: "M16 12h.01" }));
  function ProfileHeader({ profile, onEditProfile, onMessage, className = "" }) {
    const { person, shared = [], is_self: isSelf } = profile;
    const gh = githubLink(person.github);
    const li = linkedinLink(person.linkedin);
    const links = [
      gh && { key: "gh", href: gh.href, icon: /* @__PURE__ */ import_react7.default.createElement(GithubGlyph, null), label: gh.label, name: `${person.name} on GitHub`, external: true },
      li && { key: "li", href: li.href, icon: /* @__PURE__ */ import_react7.default.createElement(LinkedinGlyph, null), label: li.label, name: `${person.name} on LinkedIn`, external: true },
      person.school_email && { key: "mail", href: `mailto:${person.school_email}`, icon: /* @__PURE__ */ import_react7.default.createElement(MailGlyph, null), label: person.school_email, name: `Email ${person.name} at ${person.school_email}`, mono: true }
    ].filter(Boolean);
    return /* @__PURE__ */ import_react7.default.createElement("header", { className: ["gt-profile-header", className].filter(Boolean).join(" ") }, /* @__PURE__ */ import_react7.default.createElement(import_Avatar3.Avatar, { name: person.name, src: person.image_url || void 0, size: "xl", decorative: true, className: "gt-profile-header__avatar" }), /* @__PURE__ */ import_react7.default.createElement("div", { className: "gt-profile-header__main" }, /* @__PURE__ */ import_react7.default.createElement("h2", { className: "gt-profile-header__name" }, person.name), person.school && /* @__PURE__ */ import_react7.default.createElement("p", { className: "gt-profile-header__school" }, /* @__PURE__ */ import_react7.default.createElement(SchoolGlyph, null), person.school), shared.length > 0 && /* @__PURE__ */ import_react7.default.createElement("ul", { className: "gt-profile-header__roles", "aria-label": isSelf ? "Your classes" : "Classes you share" }, shared.map((s) => /* @__PURE__ */ import_react7.default.createElement("li", { key: s.class_id }, /* @__PURE__ */ import_react7.default.createElement(import_Tag.Tag, null, s.class_name, " · ", classRoleLabel(s.role))))), links.length > 0 ? /* @__PURE__ */ import_react7.default.createElement("ul", { className: "gt-profile-header__links", "aria-label": "Links" }, links.map((l) => /* @__PURE__ */ import_react7.default.createElement("li", { key: l.key }, /* @__PURE__ */ import_react7.default.createElement(
      "a",
      {
        className: ["gt-profile-header__link", l.mono ? "gt-profile-header__link--mono" : ""].filter(Boolean).join(" "),
        href: l.href,
        "aria-label": l.name,
        ...l.external ? { target: "_blank", rel: "noopener noreferrer" } : {}
      },
      l.icon,
      /* @__PURE__ */ import_react7.default.createElement("span", null, l.label)
    )))) : /* @__PURE__ */ import_react7.default.createElement("p", { className: "gt-profile-header__nolinks" }, isSelf ? "No GitHub or LinkedIn yet." : "No links added.")), /* @__PURE__ */ import_react7.default.createElement("div", { className: "gt-profile-header__actions" }, isSelf ? /* @__PURE__ */ import_react7.default.createElement(import_Button2.Button, { variant: "outline", size: "sm", iconLeft: /* @__PURE__ */ import_react7.default.createElement(UserPenGlyph, null), onClick: onEditProfile }, "Edit profile") : onMessage && /* @__PURE__ */ import_react7.default.createElement(import_Button2.Button, { variant: "outline", size: "sm", iconLeft: /* @__PURE__ */ import_react7.default.createElement(MessageGlyph, null), onClick: onMessage }, "Message")));
  }

  // ../project/components/people/ProfileTeams.jsx
  var import_react8 = __toESM(require_react());
  var import_Card = __toESM(require_Card());
  var import_Badge3 = __toESM(require_Badge());
  var import_Avatar4 = __toESM(require_Avatar());
  var ArrowRight2 = () => /* @__PURE__ */ import_react8.default.createElement("svg", { width: "14", height: "14", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true" }, /* @__PURE__ */ import_react8.default.createElement("path", { d: "M5 12h14" }), /* @__PURE__ */ import_react8.default.createElement("path", { d: "m12 5 7 7-7 7" }));
  function ProfileTeams({ profile, onNavigate, titleAs = "h3", className = "" }) {
    const { person, shared = [], is_self: isSelf } = profile;
    const T = titleAs;
    const nav = (path) => (e) => onNavigate && onNavigate(path, e);
    return /* @__PURE__ */ import_react8.default.createElement("section", { className: ["gt-profile-teams", className].filter(Boolean).join(" "), "aria-label": "Teams" }, /* @__PURE__ */ import_react8.default.createElement(T, { className: "gt-profile-section__title" }, "Teams"), !shared.length ? /* @__PURE__ */ import_react8.default.createElement("p", { className: "gt-profile-teams__none" }, isSelf ? "You are not in a class yet." : "No classes in common.") : /* @__PURE__ */ import_react8.default.createElement("div", { className: "gt-profile-teams__grid" }, shared.map((s) => {
      const mates = s.team ? s.team.members.filter((m) => m.id !== person.id) : [];
      return /* @__PURE__ */ import_react8.default.createElement(import_Card.Card, { key: s.class_id, bordered: true, titleAs: "h4", title: s.class_name, subtitle: [s.term, classRoleLabel(s.role)].filter(Boolean).join(" · "), className: "gt-profile-team" }, s.team ? /* @__PURE__ */ import_react8.default.createElement("div", { className: "gt-profile-team__body" }, /* @__PURE__ */ import_react8.default.createElement("div", { className: "gt-profile-team__row" }, /* @__PURE__ */ import_react8.default.createElement("a", { className: "gt-profile-team__name", href: teamPath(s.team.project_id), onClick: nav(teamPath(s.team.project_id)) }, s.team.name), s.team.project_role && /* @__PURE__ */ import_react8.default.createElement(import_Badge3.Badge, { projectRole: s.team.project_role })), mates.length > 0 && /* @__PURE__ */ import_react8.default.createElement("div", { className: "gt-profile-team__mates" }, /* @__PURE__ */ import_react8.default.createElement(import_Avatar4.AvatarGroup, { names: mates.map((m) => m.name), max: 5, size: "sm" }), /* @__PURE__ */ import_react8.default.createElement("span", { className: "gt-profile-team__count" }, mates.length, " teammate", mates.length === 1 ? "" : "s")), /* @__PURE__ */ import_react8.default.createElement(
        "a",
        {
          className: "gt-profile-team__open",
          href: teamPath(s.team.project_id),
          onClick: nav(teamPath(s.team.project_id)),
          "aria-label": `Open ${s.team.name}'s team page`
        },
        "Open team page",
        /* @__PURE__ */ import_react8.default.createElement(ArrowRight2, null)
      )) : /* @__PURE__ */ import_react8.default.createElement("p", { className: "gt-profile-team__empty" }, s.role === "ta" ? "Teaching assistant in this class." : s.role === "instructor" ? "Teaches this class." : isSelf ? "You are not on a team in this class yet." : "Not on a team in this class yet."));
    })));
  }

  // ../project/components/people/ProfileStaffLinks.jsx
  var import_react9 = __toESM(require_react());
  var import_Card2 = __toESM(require_Card());
  var G4 = ({ size = 16, children }) => /* @__PURE__ */ import_react9.default.createElement("svg", { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true" }, children);
  var ICONS = {
    board: /* @__PURE__ */ import_react9.default.createElement(G4, null, /* @__PURE__ */ import_react9.default.createElement("rect", { width: "18", height: "18", x: "3", y: "3", rx: "2" }), /* @__PURE__ */ import_react9.default.createElement("path", { d: "M8 7v7" }), /* @__PURE__ */ import_react9.default.createElement("path", { d: "M12 7v4" }), /* @__PURE__ */ import_react9.default.createElement("path", { d: "M16 7v9" })),
    // SquareKanban
    documents: /* @__PURE__ */ import_react9.default.createElement(G4, null, /* @__PURE__ */ import_react9.default.createElement("path", { d: "M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" }), /* @__PURE__ */ import_react9.default.createElement("path", { d: "M14 2v5a1 1 0 0 0 1 1h5" }), /* @__PURE__ */ import_react9.default.createElement("path", { d: "M10 9H8" }), /* @__PURE__ */ import_react9.default.createElement("path", { d: "M16 13H8" }), /* @__PURE__ */ import_react9.default.createElement("path", { d: "M16 17H8" })),
    // FileText
    tsrs: /* @__PURE__ */ import_react9.default.createElement(G4, null, /* @__PURE__ */ import_react9.default.createElement("rect", { width: "8", height: "4", x: "8", y: "2", rx: "1", ry: "1" }), /* @__PURE__ */ import_react9.default.createElement("path", { d: "M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" }), /* @__PURE__ */ import_react9.default.createElement("path", { d: "m9 14 2 2 4-4" })),
    // ClipboardCheck
    attendance: /* @__PURE__ */ import_react9.default.createElement(G4, null, /* @__PURE__ */ import_react9.default.createElement("path", { d: "M8 2v3" }), /* @__PURE__ */ import_react9.default.createElement("path", { d: "M16 2v3" }), /* @__PURE__ */ import_react9.default.createElement("rect", { x: "3", y: "3", width: "18", height: "18", rx: "2" }), /* @__PURE__ */ import_react9.default.createElement("path", { d: "M3 9h18" }), /* @__PURE__ */ import_react9.default.createElement("path", { d: "m9 15 2 2 4-4" }))
    // CalendarCheck
  };
  var Chevron2 = () => /* @__PURE__ */ import_react9.default.createElement(G4, { size: 16 }, /* @__PURE__ */ import_react9.default.createElement("path", { d: "m9 18 6-6-6-6" }));
  function ProfileStaffLinks({ profile, onNavigate, titleAs = "h3", className = "" }) {
    const groups = staffGroups(profile);
    if (!groups.length) return null;
    const many = groups.length > 1;
    return /* @__PURE__ */ import_react9.default.createElement(import_Card2.Card, { titleAs, title: "For staff", subtitle: `Only TAs and instructors of ${many ? "these classes" : groups[0].entry.class_name} see this.`, className: ["gt-profile-staff", className].filter(Boolean).join(" ") }, groups.map(({ entry, links }) => /* @__PURE__ */ import_react9.default.createElement("div", { key: entry.class_id, className: "gt-profile-staff__group" }, many && /* @__PURE__ */ import_react9.default.createElement("p", { className: "gt-profile-staff__class" }, entry.class_name, " · ", entry.team.name), /* @__PURE__ */ import_react9.default.createElement("ul", { className: "gt-profile-staff__links", "aria-label": `${entry.class_name}, ${entry.team.name}` }, links.map((l) => /* @__PURE__ */ import_react9.default.createElement("li", { key: l.key }, /* @__PURE__ */ import_react9.default.createElement("a", { className: "gt-profile-staff__link", href: l.path, onClick: (e) => onNavigate && onNavigate(l.path, e, l.state) }, /* @__PURE__ */ import_react9.default.createElement("span", { className: "gt-profile-staff__icon" }, ICONS[l.key]), /* @__PURE__ */ import_react9.default.createElement("span", { className: "gt-profile-staff__text" }, /* @__PURE__ */ import_react9.default.createElement("span", { className: "gt-profile-staff__label" }, l.label), /* @__PURE__ */ import_react9.default.createElement("span", { className: "gt-profile-staff__detail" }, l.detail)), /* @__PURE__ */ import_react9.default.createElement(Chevron2, null))))))));
  }

  // ../project/components/people/ProfilePage.jsx
  var import_react10 = __toESM(require_react());
  var import_Card3 = __toESM(require_Card());
  var import_Button3 = __toESM(require_Button());
  var import_EmptyState2 = __toESM(require_EmptyState());
  var G5 = ({ size = 16, children }) => /* @__PURE__ */ import_react10.default.createElement("svg", { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true" }, children);
  var LockGlyph = () => /* @__PURE__ */ import_react10.default.createElement(G5, { size: 28 }, /* @__PURE__ */ import_react10.default.createElement("circle", { cx: "12", cy: "16", r: "1" }), /* @__PURE__ */ import_react10.default.createElement("rect", { x: "3", y: "10", width: "18", height: "12", rx: "2" }), /* @__PURE__ */ import_react10.default.createElement("path", { d: "M7 10V7a5 5 0 0 1 10 0v3" }));
  var EyeGlyph = () => /* @__PURE__ */ import_react10.default.createElement(G5, { size: 14 }, /* @__PURE__ */ import_react10.default.createElement("path", { d: "M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" }), /* @__PURE__ */ import_react10.default.createElement("circle", { cx: "12", cy: "12", r: "3" }));
  function ProfilePage({
    profile,
    status = "ready",
    currentClassId,
    onEditProfile,
    onMessage,
    onNavigate,
    onRetry,
    onHome,
    className = ""
  }) {
    const cls = ["gt-profile", className].filter(Boolean).join(" ");
    if (status === "loading") {
      return /* @__PURE__ */ import_react10.default.createElement("div", { className: cls, "aria-busy": "true" }, /* @__PURE__ */ import_react10.default.createElement("span", { className: "gt-visually-hidden", role: "status" }, "Loading profile"), /* @__PURE__ */ import_react10.default.createElement(import_Card3.Card, { className: "gt-profile__head" }, /* @__PURE__ */ import_react10.default.createElement("div", { className: "gt-profile__ghost-head" }, /* @__PURE__ */ import_react10.default.createElement(import_EmptyState2.Skeleton, { width: 64, height: 64, circle: true }), /* @__PURE__ */ import_react10.default.createElement("div", { className: "gt-profile__ghost-lines" }, /* @__PURE__ */ import_react10.default.createElement(import_EmptyState2.Skeleton, { width: 220, height: 22 }), /* @__PURE__ */ import_react10.default.createElement(import_EmptyState2.Skeleton, { width: 140, height: 13 }), /* @__PURE__ */ import_react10.default.createElement(import_EmptyState2.Skeleton, { width: 260, height: 22, radius: 7 })))), /* @__PURE__ */ import_react10.default.createElement("div", { className: "gt-profile__body" }, /* @__PURE__ */ import_react10.default.createElement("div", { className: "gt-profile__ghost-card" }, /* @__PURE__ */ import_react10.default.createElement(import_EmptyState2.Skeleton, { width: 72, height: 16 }), /* @__PURE__ */ import_react10.default.createElement(import_EmptyState2.Skeleton, { height: 132, radius: 7 }))));
    }
    if (status === "hidden") {
      return /* @__PURE__ */ import_react10.default.createElement("div", { className: cls }, /* @__PURE__ */ import_react10.default.createElement(
        import_EmptyState2.EmptyState,
        {
          titleAs: "h2",
          icon: /* @__PURE__ */ import_react10.default.createElement(LockGlyph, null),
          title: "You can’t see this person",
          description: "A profile is visible to people who share a class with its owner.",
          action: onHome && /* @__PURE__ */ import_react10.default.createElement(import_Button3.Button, { variant: "outline", onClick: onHome }, "Go to Home")
        }
      ));
    }
    if (status === "failed") {
      return /* @__PURE__ */ import_react10.default.createElement("div", { className: cls }, /* @__PURE__ */ import_react10.default.createElement(import_EmptyState2.EmptyState, { variant: "error", titleAs: "h2", title: "This profile didn’t load.", description: "Check your connection, then try again.", onRetry }));
    }
    const ordered = { ...profile, shared: orderShared(profile.shared, currentClassId) };
    const hasStaff = staffGroups(ordered).length > 0;
    const sparseSelf = profile.is_self && isSparse(profile.person);
    return /* @__PURE__ */ import_react10.default.createElement("div", { className: cls }, /* @__PURE__ */ import_react10.default.createElement(import_Card3.Card, { className: "gt-profile__head" }, /* @__PURE__ */ import_react10.default.createElement(ProfileHeader, { profile: ordered, onEditProfile, onMessage }), sparseSelf && /* @__PURE__ */ import_react10.default.createElement("p", { className: "gt-profile__nudge" }, "Add a photo, your school, GitHub and LinkedIn so teammates know who they are working with.", " ", /* @__PURE__ */ import_react10.default.createElement("button", { type: "button", className: "gt-profile__nudge-link", onClick: onEditProfile }, "Edit profile"))), /* @__PURE__ */ import_react10.default.createElement("div", { className: ["gt-profile__body", hasStaff ? "gt-profile__body--staff" : ""].filter(Boolean).join(" ") }, /* @__PURE__ */ import_react10.default.createElement(ProfileTeams, { profile: ordered, onNavigate }), hasStaff && /* @__PURE__ */ import_react10.default.createElement("aside", { className: "gt-profile__aside", "aria-label": "For staff" }, /* @__PURE__ */ import_react10.default.createElement(ProfileStaffLinks, { profile: ordered, onNavigate }))), profile.is_self && /* @__PURE__ */ import_react10.default.createElement("p", { className: "gt-profile__visibility" }, /* @__PURE__ */ import_react10.default.createElement(EyeGlyph, null), "People who share a class with you see this page, without your school email."));
  }

  // ../project/components/round-entry.jsx
  var NS = window.GrepThinkDesignSystem_36e7e3 || (window.GrepThinkDesignSystem_36e7e3 = {});
  if (!NS.NotificationsBell) {
    Object.assign(NS, {
      ProfileMenu,
      HeaderActions,
      PersonLink,
      PersonHoverCard,
      projectRoleLabel,
      NotificationsModel,
      NOTIFICATION_KINDS,
      NotificationItem,
      NotificationIcon,
      NotificationsPanel,
      NotificationsBell,
      PeopleModel,
      ProfileHeader,
      ProfileTeams,
      ProfileStaffLinks,
      ProfilePage
    });
  }
})();
