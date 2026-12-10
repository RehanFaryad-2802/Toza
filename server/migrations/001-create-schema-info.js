exports.up = (pgm) => {
  pgm.createTable("schema_info", {
    id: { type: "serial", primaryKey: true },
    name: { type: "varchar(100)", notNull: true, unique: true },
    applied_at: { type: "timestamptz", notNull: true, default: pgm.func("CURRENT_TIMESTAMP") }
  });
};

exports.down = (pgm) => {
  pgm.dropTable("schema_info");
};
