import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDemoSession,
  describePendingDestination,
  resolvePostLoginView,
  validatePlatformSignIn,
} from './authLogic';

test('validatePlatformSignIn validates email and password strictly', () => {
  const empty = validatePlatformSignIn({
    mode: 'email',
    email: '',
    password: '',
    githubHandle: '',
    persona: 'founder',
  });
  assert.equal(empty.valid, false);
  assert.ok(empty.errors.email);
  assert.ok(empty.errors.password);

  const shortPass = validatePlatformSignIn({
    mode: 'email',
    email: 'founder@acme.io',
    password: '123',
    githubHandle: '',
    persona: 'founder',
  });
  assert.equal(shortPass.valid, false);
  assert.ok(shortPass.errors.password);

  const ok = validatePlatformSignIn({
    mode: 'email',
    email: 'elena.park@acme.io',
    password: 'secret-password',
    githubHandle: '',
    persona: 'founder',
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.session?.name, 'Elena Park');
  assert.equal(ok.session?.persona, 'founder');
});

test('validatePlatformSignIn supports GitHub handle normalization and validation', () => {
  const bad = validatePlatformSignIn({
    mode: 'github',
    email: '',
    password: '',
    githubHandle: '@',
    persona: 'builder',
  });
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.githubHandle);

  const ok = validatePlatformSignIn({
    mode: 'github',
    email: '',
    password: '',
    githubHandle: 'https://github.com/aaravm',
    persona: 'builder',
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.session?.handle, 'aaravm');
  assert.equal(ok.session?.persona, 'builder');
});

test('createDemoSession and resolvePostLoginView resolve expected destinations', () => {
  const founder = createDemoSession('founder');
  assert.equal(founder.name, 'Maya Chen');

  assert.equal(resolvePostLoginView('builders', 'founder'), 'builders');
  assert.equal(resolvePostLoginView('home', 'builder'), 'yard');
  assert.equal(resolvePostLoginView('login', 'founder'), 'yard');
  assert.equal(describePendingDestination('hire'), 'For Founders Studio');
});
