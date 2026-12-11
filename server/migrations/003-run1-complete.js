exports.up = (pgm) => {
  pgm.addColumns("users", {
    phone: { type: "varchar(32)", unique: true },
    phone_verified: { type: "boolean", notNull: true, default: false },
    account_status: { type: "varchar(20)", notNull: true, default: "active" },
    last_seen_visibility: { type: "varchar(20)", notNull: true, default: "everyone" },
    avatar_visibility: { type: "varchar(20)", notNull: true, default: "everyone" },
    about_visibility: { type: "varchar(20)", notNull: true, default: "everyone" },
    search_visibility: { type: "varchar(20)", notNull: true, default: "contacts" },
    about: { type: "varchar(140)" },
    login_failed_count: { type: "integer", notNull: true, default: 0 },
    login_locked_until: { type: "timestamptz" },
    banned_phone: { type: "boolean", notNull: true, default: false }
  });
  pgm.createTable("devices", {
    id: { type: "uuid", primaryKey: true, default: pgm.func("gen_random_uuid()") },
    user_id: { type: "uuid", notNull: true, references: "users", onDelete: "CASCADE" },
    device_id: { type: "varchar(255)", notNull: true },
    name: { type: "varchar(100)", notNull: true },
    last_used_at: { type: "timestamptz", notNull: true, default: pgm.func("CURRENT_TIMESTAMP") }
  });
  pgm.addConstraint("devices", "devices_user_device_unique", { unique: ["user_id", "device_id"] });
  pgm.createTable("phone_code_requests", {
    id: { type: "uuid", primaryKey: true, default: pgm.func("gen_random_uuid()") },
    phone: { type: "varchar(32)", notNull: true },
    purpose: { type: "varchar(20)", notNull: true },
    requested_at: { type: "timestamptz", notNull: true, default: pgm.func("CURRENT_TIMESTAMP") }
  });
  pgm.createTable("account_activity", {
    id: { type: "uuid", primaryKey: true, default: pgm.func("gen_random_uuid()") },
    user_id: { type: "uuid", notNull: true, references: "users", onDelete: "CASCADE" },
    activity_date: { type: "date", notNull: true }
  });
  pgm.addConstraint("account_activity", "account_activity_unique", { unique: ["user_id", "activity_date"] });
  pgm.createTable("message_requests", {
    id: { type: "uuid", primaryKey: true, default: pgm.func("gen_random_uuid()") },
    conversation_id: { type: "uuid", notNull: true, references: "conversations", onDelete: "CASCADE" },
    sender_id: { type: "uuid", notNull: true, references: "users", onDelete: "CASCADE" },
    receiver_id: { type: "uuid", notNull: true, references: "users", onDelete: "CASCADE" },
    status: { type: "varchar(20)", notNull: true, default: "pending" },
    last_sender_message_at: { type: "timestamptz" },
    created_at: { type: "timestamptz", notNull: true, default: pgm.func("CURRENT_TIMESTAMP") }
  });
  pgm.addColumns("conversations", {
    pinned: { type: "boolean", notNull: true, default: false },
    muted: { type: "boolean", notNull: true, default: false },
    archived: { type: "boolean", notNull: true, default: false },
    request_status: { type: "varchar(20)", notNull: true, default: "accepted" }
  });
  pgm.addColumns("conversation_members", {
    pinned: { type: "boolean", notNull: true, default: false },
    muted: { type: "boolean", notNull: true, default: false },
    archived: { type: "boolean", notNull: true, default: false }
  });
  pgm.addColumns("messages", {
    client_uuid: { type: "uuid", unique: true },
    deleted_for_everyone_at: { type: "timestamptz" },
    forwarded_from_id: { type: "uuid", references: "messages", onDelete: "SET NULL" }
  });
  pgm.createTable("message_reactions", {
    message_id: { type: "uuid", notNull: true, references: "messages", onDelete: "CASCADE" },
    user_id: { type: "uuid", notNull: true, references: "users", onDelete: "CASCADE" },
    emoji: { type: "varchar(16)", notNull: true },
    created_at: { type: "timestamptz", notNull: true, default: pgm.func("CURRENT_TIMESTAMP") }
  });
  pgm.addConstraint("message_reactions", "message_reactions_pkey", { primaryKey: ["message_id", "user_id", "emoji"] });
  pgm.createTable("pinned_messages", {
    conversation_id: { type: "uuid", notNull: true, references: "conversations", onDelete: "CASCADE" },
    message_id: { type: "uuid", notNull: true, references: "messages", onDelete: "CASCADE" },
    pinned_by: { type: "uuid", notNull: true, references: "users", onDelete: "CASCADE" },
    pinned_at: { type: "timestamptz", notNull: true, default: pgm.func("CURRENT_TIMESTAMP") }
  });
  pgm.addConstraint("pinned_messages", "pinned_messages_pkey", { primaryKey: ["conversation_id", "message_id"] });
  pgm.createTable("starred_messages", {
    user_id: { type: "uuid", notNull: true, references: "users", onDelete: "CASCADE" },
    message_id: { type: "uuid", notNull: true, references: "messages", onDelete: "CASCADE" },
    starred_at: { type: "timestamptz", notNull: true, default: pgm.func("CURRENT_TIMESTAMP") }
  });
  pgm.addConstraint("starred_messages", "starred_messages_pkey", { primaryKey: ["user_id", "message_id"] });
};

exports.down = (pgm) => {
  ["starred_messages", "pinned_messages", "message_reactions", "message_requests", "account_activity", "phone_code_requests", "devices"].forEach((name) => pgm.dropTable(name));
  pgm.dropColumns("messages", ["client_uuid", "deleted_for_everyone_at", "forwarded_from_id"]);
  pgm.dropColumns("conversation_members", ["pinned", "muted", "archived"]);
  pgm.dropColumns("conversations", ["pinned", "muted", "archived", "request_status"]);
  pgm.dropColumns("users", ["phone", "phone_verified", "account_status", "last_seen_visibility", "avatar_visibility", "about_visibility", "search_visibility", "about", "login_failed_count", "login_locked_until", "banned_phone"]);
};
