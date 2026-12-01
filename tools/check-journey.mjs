// Run inside the disposable browser profile opened by play-check. Real key events drive the
// fixed-step game. Both outcomes come from the live fight, including a full twelve-wave clear.
export function checkJourney() {
  const game = window.__game;
  const check = (ok, reason) => { if (!ok) throw new Error(reason); };
  const info = () => game.info();
  const hold = (code, ticks) => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    game.step(ticks);
    window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    game.step(1);
  };
  const room = () => game.world.room;
  const goEast = () => {
    for (let n = 0; n < 50 && game.player.x < room().sockets.crossing.x - 10; n++) hold('KeyD', 10);
    check(Math.abs(game.player.x - room().sockets.crossing.x) < 28, 'Eastern gate unreachable on foot');
  };
  const descend = () => {
    goEast();
    check(info().cam.x > info().viewSize.w, 'Camera did not travel a full screen');
    check(info().journey.location === 'bardo', 'Walking through camp started a run');
    game.pause(false);
    const tap = (code) => {
      window.dispatchEvent(new KeyboardEvent('keydown', { code }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    };
    tap('KeyP'); tap('KeyE'); tap('KeyP');
    game.step(1);
    check(!info().journey.passage, 'Pressing E during pause queued a descent');
    hold('KeyE', 1);
    game.step(40);
    check(info().journey.location === 'mictlan', 'Gate did not descend');
    check(game.sim.wave === 0 && game.sim.hp === game.sim.maxHp, 'Descent inherited a previous fight');
    game.step(170);
    check(game.sim.enemies.length > 0, 'First wave failed to spawn in the realm');
  };
  const finish = (bot, result, expectedReturns) => {
    game.autoplay(bot);
    for (let n = 0; n < 120 && !game.sim.result; n++) game.step(240);
    check(game.sim.result === result, 'Expected ' + result + ', got ' + game.sim.result);
    game.autoplay(null);
    game.step(80);
    check(info().journey.returns === expectedReturns, 'Run result was not recorded exactly once');
    hold('KeyE', 1);
    game.step(45);
    check(info().journey.location === 'bardo' && game.sim.enemies.length === 0, 'Return failed to restore peaceful camp');
    check(info().journey.residents.length === Math.min(4, expectedReturns + 1), 'Wrong resident roster after return');
  };

  game.pause(true);
  check(info().journey.location === 'bardo' && info().journey.residents.length === 1, 'New game should start in camp with Nell');
  game.step(1200);
  check(game.sim.wave === 0 && !game.sim.enemies.length, 'Monsters spawned in camp');
  hold('KeyE', 1);
  check(info().journey.speaker === 'keeper', 'Initial resident did not speak');
  hold('KeyE', 1);
  check(!info().journey.speaker && !info().journey.passage, 'Talking near the hearth started a run');
  const lookout = room().sockets.lookout;
  for (let i = 0; i < 110 && game.player.x < lookout.x - 3; i++) hold('KeyD', 3);
  for (let i = 0; i < 32 && game.player.y < lookout.y - 5; i++) hold('KeyS', 3);
  check(Math.hypot(game.player.x - lookout.x, game.player.y - lookout.y) < 20 && info().cam.y > 65,
    'The lower overlook could not be reached on foot');
  hold('KeyE', 1);
  check(game.heard().some(([, name]) => name === 'harp'), 'The wind harp did not sound');
  hold('KeyE', 1);
  for (let i = 0; i < 32 && game.player.y > room().sockets.crossing.y; i++) hold('KeyW', 3);
  descend(); finish(null, 'dead', 1);
  descend(); finish('skilled', 'won', 2);
  descend(); finish(null, 'dead', 3);
  game.step(1200);
  check(info().journey.returns === 3 && game.sim.enemies.length === 0, 'Waiting at camp changed progress');
  return { outcomes: ['dead', 'won', 'dead'], residents: info().journey.residents, returns: info().journey.returns };
}
