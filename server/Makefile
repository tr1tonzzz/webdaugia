CC ?= cc
CFLAGS ?= -std=c11 -O2 -Wall -Wextra -Wpedantic
UNAME := $(shell uname -s)
LDLIBS = -lsqlite3
ifneq ($(UNAME),Darwin)
LDLIBS += -lcrypto
endif
SOURCES = main.c storage.c actions.c scheduler.c transport.c
OBJECTS = $(SOURCES:.c=.o)
all: auction-server
auction-server: $(OBJECTS)
	$(CC) $(CFLAGS) $(OBJECTS) -o $@ $(LDLIBS)
%.o: %.c server.h
	$(CC) $(CFLAGS) -c $< -o $@
clean:
	rm -f auction-server $(OBJECTS)
.PHONY: all clean
