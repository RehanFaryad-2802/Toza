exports.up = (pgm) => {
  pgm.createExtension("pgcrypto", { ifNotExists: true });

  pgm.createTable("users", {
    id: { type: "uuid", primaryKey: true, default: pgm.func("gen_random_uuid()") },
    username: { type: "varchar(40)", notNull: true, unique: true },
    display_name: { type: "varchar(100)", notNull: true },
    email: { type: "varchar(255)", unique: true },
    password_hash: { type: "varchar(255)" },
    password_salt: { type: "varchar(255)" },
    avatar_url: { type: "text" },
    status: { type: "text", notNull: true, default: "offline" },
    status_message: { type: "text" },
    firebase_uid: { type: "varchar(255)", unique: true },
    created_at: { type: "timestamptz", notNull: true, default: pgm.func("CURRENT_TIMESTAMP") },
    updated_at: { type: "timestamptz", notNull: true, default: pgm.func("CURRENT_TIMESTAMP") }
  });
  pgm.createIndex("users", "username");
  pgm.createIndex("users", "email");

  pgm.createTable("auth_sessions", {
    id: { type: "uuid", primaryKey: true, default: pgm.func("gen_random_uuid()") },
    user_id: { type: "uuid", notNull: true, references: "users", onDelete: "CASCADE" },
    token_hash: { type: "varchar(64)", notNull: true, unique: true },
    expires_at: { type: "timestamptz", notNull: true },
    created_at: { type: "timestamptz", notNull: true, default: pgm.func("CURRENT_TIMESTAMP") }
  });
  pgm.createIndex("auth_sessions", "user_id");

  pgm.createTable("contacts", {
    owner_id: { type: "uuid", notNull: true, references: "users", onDelete: "CASCADE" },
    contact_id: { type: "uuid", notNull: true, references: "users", onDelete: "CASCADE" },
    created_at: { type: "timestamptz", notNull: true, default: pgm.func("CURRENT_TIMESTAMP") }
  });
  pgm.addConstraint("contacts", "contacts_pkey", { primaryKey: ["owner_id", "contact_id"] });
  pgm.addConstraint("contacts", "contacts_not_self", { check: "owner_id <> contact_id" });

  pgm.createTable("conversations", {
    id: { type: "uuid", primaryKey: true, default: pgm.func("gen_random_uuid()") },
    type: { type: "varchar(20)", notNull: true, default: "direct" },
    title: { type: "varchar(100)" },
    created_by: { type: "uuid", references: "users", onDelete: "SET NULL" },
    created_at: { type: "timestamptz", notNull: true, default: pgm.func("CURRENT_TIMESTAMP") },
    updated_at: { type: "timestamptz", notNull: true, default: pgm.func("CURRENT_TIMESTAMP") }
  });

  pgm.createTable("conversation_members", {
    conversation_id: { type: "uuid", notNull: true, references: "conversations", onDelete: "CASCADE" },
    user_id: { type: "uuid", notNull: true, references: "users", onDelete: "CASCADE" },
    role: { type: "varchar(20)", notNull: true, default: "member" },
    joined_at: { type: "timestamptz", notNull: true, default: pgm.func("CURRENT_TIMESTAMP") },
    last_read_at: { type: "timestamptz" }
  });
  pgm.addConstraint("conversation_members", "conversation_members_pkey", { primaryKey: ["conversation_id", "user_id"] });

  pgm.createTable("messages", {
    id: { type: "uuid", primaryKey: true, default: pgm.func("gen_random_uuid()") },
    conversation_id: { type: "uuid", notNull: true, references: "conversations", onDelete: "CASCADE" },
    sender_id: { type: "uuid", notNull: true, references: "users", onDelete: "CASCADE" },
    body: { type: "text", notNull: true },
    message_type: { type: "varchar(20)", notNull: true, default: "text" },
    media_url: { type: "text" },
    reply_to_id: { type: "uuid", references: "messages", onDelete: "SET NULL" },
    deleted_at: { type: "timestamptz" },
    created_at: { type: "timestamptz", notNull: true, default: pgm.func("CURRENT_TIMESTAMP") },
    edited_at: { type: "timestamptz" }
  });
  pgm.createIndex("messages", ["conversation_id", "created_at"]);
  pgm.createIndex("messages", "sender_id");

  pgm.createTable("message_receipts", {
    message_id: { type: "uuid", notNull: true, references: "messages", onDelete: "CASCADE" },
    user_id: { type: "uuid", notNull: true, references: "users", onDelete: "CASCADE" },
    delivered_at: { type: "timestamptz" },
    read_at: { type: "timestamptz" }
  });
  pgm.addConstraint("message_receipts", "message_receipts_pkey", { primaryKey: ["message_id", "user_id"] });

  pgm.createTable("push_tokens", {
    id: { type: "serial", primaryKey: true },
    user_id: { type: "uuid", notNull: true, references: "users", onDelete: "CASCADE" },
    token: { type: "varchar(500)", notNull: true, unique: true },
    platform: { type: "varchar(20)", notNull: true },
    created_at: { type: "timestamptz", notNull: true, default: pgm.func("CURRENT_TIMESTAMP") }
  });

  pgm.createTable("blocks", {
    blocker_id: { type: "uuid", notNull: true, references: "users", onDelete: "CASCADE" },
    blocked_id: { type: "uuid", notNull: true, references: "users", onDelete: "CASCADE" },
    created_at: { type: "timestamptz", notNull: true, default: pgm.func("CURRENT_TIMESTAMP") }
  });
  pgm.addConstraint("blocks", "blocks_pkey", { primaryKey: ["blocker_id", "blocked_id"] });
};

exports.down = (pgm) => {
  ["blocks", "push_tokens", "message_receipts", "messages", "conversation_members",
    "conversations", "contacts", "auth_sessions", "users"].forEach((name) => pgm.dropTable(name));
};
