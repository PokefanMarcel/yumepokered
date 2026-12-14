; see constants/player_constants.asm

DefaultNamesPlayer:
	db #NEW_NAME_LABEL
FOR n, 1, NUM_PLAYER_NAMES + 1
	next #PLAYERNAME{d:n}
ENDR
	db "@"

DefaultNamesPlayerF:
	db #NEW_NAME_LABEL
FOR n, 1, NUM_PLAYER_NAMES + 1
	next #PLAYERFNAME{d:n}
ENDR
	db "@"

DefaultNamesRival:
	db #NEW_NAME_LABEL
FOR n, 1, NUM_PLAYER_NAMES + 1
	next #RIVALNAME{d:n}
ENDR
	db "@"
