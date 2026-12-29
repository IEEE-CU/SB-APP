"use strict";

// AUD-032: a public note is read by anyone who passes the hub and unit checks; a private
// one only by its author and administrators.
const noteVisibility = (user) =>
  user.isSuperAdmin ? {} : { OR: [{ isPublic: true }, { authorId: user.id }] };

module.exports = { noteVisibility };
