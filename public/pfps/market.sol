// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

interface IERC20 {
    function transfer(address, uint256) external returns (bool);
    function transferFrom(address, address, uint256) external returns (bool);
}

contract LimitOrderbookDEX {

    uint256 public nextOrderId;

    struct Order {
        uint256 id;
        address maker;

        address tokenIn;
        address tokenOut;

        uint256 amountIn;
        uint256 minAmountOut;

        uint256 filledIn;
        uint256 filledOut;

        uint64 expiry;
        bool cancelled;
        bool closed;
    }

    mapping(uint256 => Order) public orders;

    event OrderPlaced(uint256 id, address maker);
    event OrderMatched(uint256 a, uint256 b, uint256 outAmount);
    event OrderCancelled(uint256 id);
    event Claimed(uint256 id);

    /*//////////////////////////////////////////////////////////////
                             CREATE ORDER
    //////////////////////////////////////////////////////////////*/

    function lock(
        address tokenIn,
        address tokenOut,
        uint256 amountIn,
        uint256 minAmountOut,
        uint64 expiry
    ) external returns (uint256 id) {
        require(amountIn > 0 && minAmountOut > 0);
        require(tokenIn != tokenOut);
        require(expiry > block.timestamp);

        IERC20(tokenIn).transferFrom(msg.sender, address(this), amountIn);

        id = ++nextOrderId;

        orders[id] = Order({
            id: id,
            maker: msg.sender,
            tokenIn: tokenIn,
            tokenOut: tokenOut,
            amountIn: amountIn,
            minAmountOut: minAmountOut,
            filledIn: 0,
            filledOut: 0,
            expiry: expiry,
            cancelled: false,
            closed: false
        });

        emit OrderPlaced(id, msg.sender);
    }

    /*//////////////////////////////////////////////////////////////
                              MATCH
    //////////////////////////////////////////////////////////////*/

    function matchOrders(uint256 a, uint256 b) external {
        Order storage A = orders[a];
        Order storage B = orders[b];

        require(!A.cancelled && !B.cancelled && !A.closed && !B.closed);
        require(block.timestamp < A.expiry && block.timestamp < B.expiry);

        require(A.tokenIn == B.tokenOut && A.tokenOut == B.tokenIn);

        // price compatibility
        require(A.minAmountOut * B.minAmountOut <= A.amountIn * B.amountIn);

        uint256 Arem = A.minAmountOut - A.filledOut;
        uint256 Brem = B.minAmountOut - B.filledOut;

        uint256 tradeOut = Arem < Brem ? Arem : Brem;
        require(tradeOut > 0);

        uint256 Ain = tradeOut * A.amountIn / A.minAmountOut;
        uint256 Bin = tradeOut * B.amountIn / B.minAmountOut;

        A.filledOut += tradeOut;
        A.filledIn  += Ain;

        B.filledOut += tradeOut;
        B.filledIn  += Bin;

        if (A.filledOut == A.minAmountOut) A.closed = true;
        if (B.filledOut == B.minAmountOut) B.closed = true;

        emit OrderMatched(a, b, tradeOut);
    }

    /*//////////////////////////////////////////////////////////////
                              CLAIM
    //////////////////////////////////////////////////////////////*/

    function claim(uint256 id) external {
        Order storage o = orders[id];
        require(msg.sender == o.maker);

        uint256 out = o.filledOut;
        uint256 inRemain = o.amountIn - o.filledIn;

        require(out > 0 || o.cancelled || block.timestamp >= o.expiry);

        o.filledOut = 0;
        o.filledIn = o.amountIn;
        o.closed = true;

        if (out > 0) IERC20(o.tokenOut).transfer(o.maker, out);
        if (inRemain > 0) IERC20(o.tokenIn).transfer(o.maker, inRemain);

        emit Claimed(id);
    }

    /*//////////////////////////////////////////////////////////////
                              CANCEL
    //////////////////////////////////////////////////////////////*/

    function cancel(uint256 id) external {
        Order storage o = orders[id];
        require(msg.sender == o.maker);
        require(!o.cancelled);
        require(block.timestamp < o.expiry);

        o.cancelled = true;

        emit OrderCancelled(id);
    }
}
