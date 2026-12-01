CC ?= cc
CFLAGS ?= -std=c11 -O2 -Wall -Wextra -Wpedantic
UNAME := $(shell uname -s)
LDLIBS = -lsqlite3
ifneq ($(UNAME),Darwin)
LDLIBS += -lcrypto
endif
all: auction-server
auction-server: main.c
	$(CC) $(CFLAGS) main.c -o $@ $(LDLIBS)
clean:
	rm -f auction-server
.PHONY: all clean
