CC ?= cc
CFLAGS ?= -std=c11 -O2 -Wall -Wextra -Wpedantic
all: auction-client
auction-client: main.c
	$(CC) $(CFLAGS) main.c -o $@ -lsqlite3
clean:
	rm -f auction-client
.PHONY: all clean
