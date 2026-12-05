import StartGame from './game/main';

document.addEventListener('DOMContentLoaded', () => {

    const game = StartGame('game-container');
    // handy for debugging from the browser console
    window.__zhizhi = game;

});
