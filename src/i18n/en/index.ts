/**
 * The English texts: the whole set, and the shape every other language follows.
 *
 * One file per part of the app (`library`, `player`, …), each gathering the JSON files of its
 * screens under one key per screen.
 */
import library from './library';
import player from './player';
import rooms from './rooms';
import server from './server';
import signal from './signal';
import sources from './sources';

export default { ...library, ...player, ...rooms, ...server, ...signal, ...sources };
