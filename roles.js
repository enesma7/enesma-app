/* Role combinations for Transaction Center users and E-Sign User Records.
 * A person can have one role, or agent together with team leader, TC, and/or admin.
 * The owner keeps admin. Nothing here creates a second login. */
(function (root) {
  'use strict';
  var ONBOARD = { agent: 1, team_leader: 1, tc: 1, admin: 1 };
  var LOGIN = { agent: 1, tc: 1, admin: 1 };
  var ORDER = ['agent', 'team_leader', 'tc', 'admin'];
  var LOGIN_ORDER = ['admin', 'agent', 'tc'];
  var LABELS = { agent: 'Agent', team_leader: 'Team Leader', team: 'Team Leader', tc: 'TC', admin: 'Admin' };

  function parseRoles(value) {
    var raw = Array.isArray(value) ? value : String(value == null ? '' : value).split(',');
    var out = [];
    raw.forEach(function (r) {
      r = String(r || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
      if (r === 'team' || r === 'teamleader') r = 'team_leader';
      if (r === 'transaction_coordinator' || r === 'coordinator') r = 'tc';
      if (ONBOARD[r] && out.indexOf(r) < 0) out.push(r);
    });
    return out;
  }
  function sortOnboard(roles) {
    var have = parseRoles(roles), out = [];
    ORDER.forEach(function (r) { if (have.indexOf(r) >= 0) out.push(r); });
    return out;
  }
  function isOwner(u) { return !!(u && (u.owner === '1' || u.owner === true || u.owner === 1)); }
  function readUserRoles(u) {
    if (!u) return [];
    var list = parseRoles(u.roles);
    if (!list.length && u.role) list = parseRoles(u.role);
    if ((u.role === 'admin' || isOwner(u)) && list.indexOf('admin') < 0) list.unshift('admin');
    if (list.indexOf('team_leader') >= 0 && list.indexOf('agent') < 0) list.push('agent');
    var out = [];
    list.forEach(function (r) { if (out.indexOf(r) < 0) out.push(r); });
    return out;
  }
  function loginRoles(onboardRoles) {
    var out = [];
    parseRoles(onboardRoles).forEach(function (r) {
      var l = (r === 'agent' || r === 'team_leader') ? 'agent' : (LOGIN[r] ? r : '');
      if (l && out.indexOf(l) < 0) out.push(l);
    });
    return out;
  }
  function orderLogin(roles) {
    var have = parseRoles(roles), out = [];
    LOGIN_ORDER.forEach(function (r) { if (have.indexOf(r) >= 0) out.push(r); });
    return out;
  }
  function mergeLogin(current, add) {
    var out = orderLogin(current);
    orderLogin(add).forEach(function (r) { if (out.indexOf(r) < 0) out.push(r); });
    return orderLogin(out);
  }
  function packetRole(roles) {
    var r = parseRoles(roles);
    if (r.indexOf('team_leader') >= 0) return 'team_leader';
    if (r.indexOf('agent') >= 0) return 'agent';
    if (r.indexOf('tc') >= 0) return 'tc';
    if (r.indexOf('admin') >= 0) return 'admin';
    return 'agent';
  }
  function packetStaff(roles) {
    var p = packetRole(roles);
    return p === 'tc' || p === 'admin';
  }
  /* Highest login role when two roles conflict: admin, then team leader, then agent, then TC. */
  function primaryLogin(roles) {
    var r = parseRoles(roles);
    if (r.indexOf('admin') >= 0) return 'admin';
    if (r.indexOf('team_leader') >= 0 || r.indexOf('agent') >= 0) return 'agent';
    if (r.indexOf('tc') >= 0) return 'tc';
    return 'agent';
  }
  function roleLabel(roles) {
    var list = sortOnboard(roles);
    if (!list.length) return 'Agent';
    return list.map(function (r) { return LABELS[r] || r; }).join(' · ');
  }
  function rosterSections(person) {
    var raw = [];
    var explicitEmpty = !!(person && Array.isArray(person.roles) && !person.roles.length);
    if (person && person.roles) parseRoles(person.roles).forEach(function (r) { raw.push(r); });
    if (!explicitEmpty && person && person.role) parseRoles(person.role).forEach(function (r) { raw.push(r); });
    if (!explicitEmpty && isOwner(person)) raw.push('admin');
    if (parseRoles(raw).indexOf('team_leader') >= 0) raw.push('agent');
    var out = [];
    parseRoles(raw).forEach(function (r) {
      var k = r === 'team_leader' ? 'team' : r;
      if ((k === 'agent' || k === 'team' || k === 'tc' || k === 'admin') && out.indexOf(k) < 0) out.push(k);
    });
    if (!out.length && !explicitEmpty) out.push('agent');
    return out;
  }
  /* How obStart should attach roles. existing is a Users row or null. test never links or creates a login. */
  function planStart(existing, requested, test) {
    var want = sortOnboard(requested);
    if (!want.length) want = ['agent'];
    var packet = packetRole(want);
    var staff = packet === 'tc' || packet === 'admin';
    var teamRole = want.indexOf('team_leader') >= 0 ? 'leader' : '';
    if (test) {
      return { test: true, createUser: false, linkUserId: '', roles: orderLogin(loginRoles(want)), packet: packet, staff: staff, teamRole: teamRole, onboardRoles: want.slice(), keptAdmin: false, keptOwner: false, disableUntilSign: false };
    }
    if (existing) {
      var owner = isOwner(existing);
      var rehire = existing.active !== '1' && !owner;
      var cur = rehire ? [] : readUserRoles(existing);
      var hadAdmin = cur.indexOf('admin') >= 0;
      if (owner && !hadAdmin) { cur = cur.slice(); cur.unshift('admin'); hadAdmin = true; }
      var roles = mergeLogin(cur, loginRoles(want));
      if (hadAdmin && roles.indexOf('admin') < 0) roles.unshift('admin');
      roles = orderLogin(roles);
      return { test: false, createUser: false, linkUserId: String(existing.id || ''), roles: roles, packet: packet, staff: staff, teamRole: teamRole, onboardRoles: want.slice(), keptAdmin: hadAdmin, keptOwner: owner, disableUntilSign: false };
    }
    return { test: false, createUser: true, linkUserId: '', roles: orderLogin(loginRoles(want)), packet: packet, staff: staff, teamRole: teamRole, onboardRoles: want.slice(), keptAdmin: false, keptOwner: false, disableUntilSign: staff };
  }
  function listedUnder(person, section) { return rosterSections(person).indexOf(section) >= 0; }

  var api = {
    parseRoles: parseRoles, sortOnboard: sortOnboard, readUserRoles: readUserRoles, loginRoles: loginRoles,
    orderLogin: orderLogin, mergeLogin: mergeLogin, packetRole: packetRole, packetStaff: packetStaff, primaryLogin: primaryLogin,
    roleLabel: roleLabel, rosterSections: rosterSections, planStart: planStart, listedUnder: listedUnder, isOwner: isOwner
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ENESMA_ROLES = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
